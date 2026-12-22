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
    const { getAllByText, getByLabelText, getByText } = setup();

    expect(getAllByText("Geglättet").length).toBeGreaterThan(1);
    expect(getByText(/34\.6%/)).toBeTruthy();
    expect(getByText("2W / 1L · Roh 66.7%")).toBeTruthy();
    expect(getByLabelText("Besitzer anzeigen: Deck A")).toBeTruthy();

    fireEvent.click(getByLabelText("Besitzer anzeigen: Deck A"));

    expect(getByText("Pascal")).toBeTruthy();
    expect(getByText("Wewy")).toBeTruthy();
    expect(getByText("1W / 1L · Roh 50.0%")).toBeTruthy();
    expect(getByText("1W / 0L · Roh 100.0%")).toBeTruthy();
    expect(getByLabelText("Details ausblenden: Deck A").getAttribute("aria-expanded"))
      .toBe("true");

    fireEvent.click(getByText("Winrate", { selector: "button" }));
    const deckAGroup = getByText("Deck A").closest('[class*="deckGroup"]');
    expect(deckAGroup.textContent).toContain("Winrate");
    expect(deckAGroup.textContent).toContain("66.7%");
    expect(deckAGroup.textContent).toContain("Geglättet 34.6%");
    expect(deckAGroup.textContent).toContain("Geglättet 29.2%");
    expect(deckAGroup.textContent).toContain("Geglättet 31.8%");
  });

  it("filters decks by name and minimum game count", () => {
    const { getByLabelText, getByText, queryByText } = setup();

    fireEvent.change(getByLabelText("Deck suchen"), { target: { value: "deck a" } });
    expect(getByText("Deck A")).toBeTruthy();
    expect(queryByText("Deck B")).toBeNull();

    fireEvent.change(getByLabelText("Deck suchen"), { target: { value: "" } });
    fireEvent.change(getByLabelText("Mindestanzahl Spiele"), { target: { value: "5" } });
    expect(getByText("Deck B")).toBeTruthy();
    expect(queryByText("Deck A")).toBeNull();
  });
});
