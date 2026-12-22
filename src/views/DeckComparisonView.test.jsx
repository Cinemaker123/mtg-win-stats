// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";

vi.mock("../data/queries.js", () => ({
  useDecksQuery: () => ({
    data: {
      baum: [],
      mary: [{ id: "deck-b", name: "Deck B", wins: 4, losses: 1 }],
      pascal: [{ id: "deck-a-pascal", name: "Deck A", wins: 1, losses: 1 }],
      wewy: [{ id: "deck-a-wewy", name: "Deck A (Wewy)", wins: 1, losses: 0 }],
    },
    isLoading: false,
    isError: false,
  }),
  useGamesQuery: () => ({ data: [], isLoading: false, isError: false }),
}));

import { DeckComparisonView } from "./DeckComparisonView.jsx";

afterEach(cleanup);

function setup() {
  return render(
    <DeckComparisonView onBack={vi.fn()} isDark={false} onToggleDark={vi.fn()} />
  );
}

describe("DeckComparisonView", () => {
  it("shows smoothed rate as the main value and expands per-owner rows", () => {
    const { getByLabelText, getByText } = setup();

    let deckAGroup = getByText("Deck A").closest('[class*="deckGroup"]');
    expect(deckAGroup.textContent).toContain("34.6%");
    expect(deckAGroup.textContent).toContain("2W / 1L");
    expect(deckAGroup.textContent).not.toContain("Geglättet");
    expect(getByLabelText("Besitzer anzeigen: Deck A")).toBeTruthy();

    fireEvent.click(getByLabelText("Besitzer anzeigen: Deck A"));

    expect(getByText("Pascal")).toBeTruthy();
    expect(getByText("Wewy")).toBeTruthy();
    deckAGroup = getByText("Deck A").closest('[class*="deckGroup"]');
    expect(deckAGroup.textContent).toContain("1W / 1L");
    expect(deckAGroup.textContent).toContain("1W / 0L");
    expect(deckAGroup.textContent).toContain("29.2%");
    expect(deckAGroup.textContent).toContain("31.8%");
    expect(deckAGroup.textContent).not.toContain("Roh");
    expect(deckAGroup.textContent).not.toContain("Geglättet");
    expect(getByLabelText("Details ausblenden: Deck A").getAttribute("aria-expanded"))
      .toBe("true");

    fireEvent.click(getByText("Winrate", { selector: "button" }));
    deckAGroup = getByText("Deck A").closest('[class*="deckGroup"]');
    expect(deckAGroup.textContent).toContain("66.7%");
    expect(deckAGroup.textContent).not.toContain("Roh");
    expect(deckAGroup.textContent).not.toContain("Geglättet");
  });

  it("filters decks by name or owner, and by minimum game count", () => {
    const { getByLabelText, getByText, queryByText } = setup();

    fireEvent.change(getByLabelText("Deck suchen"), { target: { value: "deck a" } });
    expect(getByText("Deck A")).toBeTruthy();
    expect(queryByText("Deck B")).toBeNull();

    fireEvent.change(getByLabelText("Deck suchen"), { target: { value: "wewy" } });
    expect(getByText("Deck A")).toBeTruthy();
    expect(queryByText("Deck B")).toBeNull();

    fireEvent.change(getByLabelText("Deck suchen"), { target: { value: "" } });
    fireEvent.change(getByLabelText("Mindestanzahl Spiele"), { target: { value: "5" } });
    expect(getByText("Deck B")).toBeTruthy();
    expect(queryByText("Deck A")).toBeNull();
    expect(getByLabelText("Mindestanzahl Spiele").querySelectorAll("option")[0].textContent)
      .toBe("Alle Decks");
    expect(getByLabelText("Mindestanzahl Spiele").querySelectorAll("option")[1].textContent)
      .toBe("≥5 Spiele");
  });
});
