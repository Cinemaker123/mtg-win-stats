// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, cleanup, waitFor } from "@testing-library/react";

const { mutateAddDeck } = vi.hoisted(() => ({ mutateAddDeck: vi.fn() }));

// The dirty-check is the safety-critical UI logic: a touched form must not be
// thrown away by a stray backdrop tap or Escape. These tests isolate that,
// so the data layer is mocked and the modal renders on its own.
vi.mock("../data/queries.js", () => ({
  useDecksQuery: () => ({
    data: {
      baum: [
        { id: "baum-elves", name: "Elves", wins: 1, losses: 0 },
        { id: "baum-elves-wewy", name: "Elves (Wewy)", wins: 0, losses: 1 },
      ],
      mary: [],
      pascal: [
        { id: "pascal-fallout", name: "Fallout", wins: 1, losses: 10 },
        { id: "pascal-daleks", name: "Daleks (Wewy)", wins: 1, losses: 0 },
        { id: "pascal-ratten", name: "Ratten (Mary)", wins: 0, losses: 1 },
        { id: "pascal-toxic", name: "Toxic (Wewy)", wins: 0, losses: 1 },
      ],
      wewy: [
        { id: "wewy-insekten", name: "Insekten", wins: 2, losses: 1 },
        { id: "wewy-insekten-baum", name: "Insekten (Baum)", wins: 0, losses: 1 },
      ],
      lena: [],
      gast: [],
    },
    isLoading: false,
    isError: false,
  }),
}));
vi.mock("../data/mutations.js", () => ({
  useAddDeck: () => ({ mutateAsync: mutateAddDeck }),
}));
vi.mock("../supabaseClient.js", () => ({
  addGame: vi.fn(),
  updateGame: vi.fn(),
  addPlayer: vi.fn(),
}));

import { NewGameModal } from "./NewGameModal.jsx";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function setup() {
  const onClose = vi.fn();
  const utils = render(<NewGameModal onClose={onClose} onSaved={vi.fn()} />);
  // The overlay (backdrop) is the modal's root element.
  return { onClose, overlay: utils.container.firstChild, ...utils };
}

// Tap a player cell to crown a winner. This is the smallest "the form now has
// input" action, so the modal must go inert to a backdrop tap and Escape.
function enterInput(getByText) {
  fireEvent.click(getByText("Baum"));
}

describe("NewGameModal dirty-check", () => {
  it("allows a fifth player to be seated", () => {
    const { getAllByRole, getAllByText } = setup();
    const playerSelect = getAllByRole("combobox").find(
      select => select.querySelector('option[value="lena"]')
    );

    expect(playerSelect).toBeDefined();
    fireEvent.change(playerSelect, { target: { value: "lena" } });

    expect(getAllByText("Lena")).toHaveLength(1);
    expect(getAllByRole("button", { name: /entfernen$/ })).toHaveLength(5);
  });

  it("closes on a backdrop tap while untouched", () => {
    const { onClose, overlay } = setup();
    fireEvent.click(overlay);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps the modal open on a backdrop tap after input", () => {
    const { onClose, overlay, getByText } = setup();
    enterInput(getByText);
    fireEvent.click(overlay);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes on Escape while untouched", () => {
    const { onClose } = setup();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("ignores Escape after input", () => {
    const { onClose, getByText } = setup();
    enterInput(getByText);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("treats marking a starting player as input", () => {
    const { onClose, overlay, getAllByRole } = setup();
    const starter = getAllByRole("button", { name: /als Startspieler/ })[0];
    fireEvent.click(starter);
    expect(starter.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(overlay);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("NewGameModal participant seats", () => {
  it("always offers a free seat for another player", () => {
    const { getByText } = setup();
    // Create mode opens with the full pod (4) already seated. The fifth seat
    // must still exist so a guest can be added without removing anyone.
    expect(getByText("＋ Neuer Spieler")).toBeTruthy();
    expect(getByText("Gast")).toBeTruthy();
  });
});

describe("NewGameModal other players' decks", () => {
  it("groups borrowed decks separately and hides the owner suffix in the first picker", () => {
    const { getByRole } = setup();
    const deckSelect = getByRole("combobox", { name: "Pascal-Deck" });
    const ownGroup = deckSelect.querySelector('optgroup[label="Eigene Decks"]');
    const borrowedGroup = deckSelect.querySelector('optgroup[label="Geliehene Decks"]');

    expect([...ownGroup.querySelectorAll("option")].map(option => [option.textContent, option.value]))
      .toEqual([["Fallout", "Fallout"]]);
    expect([...borrowedGroup.querySelectorAll("option")].map(option => [option.textContent, option.value]))
      .toEqual([
        ["Daleks", "Daleks (Wewy)"],
        ["Ratten", "Ratten (Mary)"],
        ["Toxic", "Toxic (Wewy)"],
      ]);
  });

  it("keeps the modal open while choosing another player's deck", () => {
    const { getByRole, onClose, overlay } = setup();
    fireEvent.change(getByRole("combobox", { name: "Pascal-Deck" }), {
      target: { value: "__other_player_deck__" },
    });

    fireEvent.click(overlay);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("adds a selected deck to the current player's registry with the owner's name", async () => {
    mutateAddDeck.mockResolvedValue("pascal-insekten");
    const { getByRole } = setup();
    const ownDeckSelect = getByRole("combobox", { name: "Pascal-Deck" });
    fireEvent.change(ownDeckSelect, { target: { value: "__other_player_deck__" } });

    const otherDeckSelect = getByRole("combobox", {
      name: "Deck eines anderen Spielers für Pascal",
    });
    expect(otherDeckSelect.querySelector('optgroup[label="＋ Wewy"]')).toBeTruthy();
    expect(otherDeckSelect.querySelector('optgroup[label="＋ Baum"]')).toBeTruthy();
    expect([...otherDeckSelect.options].map(option => option.textContent))
      .toEqual(["Deck eines anderen Spielers wählen...", "Elves", "Insekten"]);

    fireEvent.change(otherDeckSelect, {
      target: { value: JSON.stringify(["wewy", "wewy-insekten"]) },
    });

    await waitFor(() => {
      expect(mutateAddDeck).toHaveBeenCalledWith({
        player: "pascal",
        name: "Insekten (Wewy)",
      });
      expect(getByRole("combobox", { name: "Pascal-Deck" }).value)
        .toBe("Insekten (Wewy)");
    });
  });
});
