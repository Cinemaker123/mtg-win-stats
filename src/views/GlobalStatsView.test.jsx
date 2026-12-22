// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";

vi.mock("../data/queries.js", () => ({
  useDecksQuery: () => ({
    data: {
      baum: [
        { id: "quick", name: "Quick", wins: 1, losses: 0 },
        { id: "steady", name: "Steady", wins: 4, losses: 6 },
      ],
      mary: [],
      pascal: [],
      wewy: [],
    },
    isLoading: false,
    isError: false,
  }),
  useGamesQuery: () => ({ data: [], isLoading: false, isError: false }),
}));

vi.mock("../components/StatCard.jsx", () => ({ StatCard: () => null }));
vi.mock("../components/PlayerStrengthChart.jsx", () => ({ PlayerStrengthChart: () => null }));
vi.mock("../components/DeckScatter.jsx", () => ({ DeckScatter: () => null }));
vi.mock("../components/StarterShare.jsx", () => ({ StarterShare: () => null }));

import { GlobalStatsView } from "./GlobalStatsView.jsx";

afterEach(cleanup);

function setup() {
  return render(
    <GlobalStatsView onBack={vi.fn()} isDark={false} onToggleDark={vi.fn()} />
  );
}

function deckRows(container) {
  return [...container.querySelector('[class*="deckList"]').querySelectorAll('[class*="row"]')];
}

describe("GlobalStatsView deck rate toggle", () => {
  it("switches deck ordering and displayed rate between raw and smoothed", () => {
    const { container, getByRole, getByText } = setup();
    const rawButton = getByRole("button", { name: "Winrate" });
    const adjustedButton = getByRole("button", { name: "Geglättet" });

    expect(adjustedButton.getAttribute("aria-pressed")).toBe("true");
    expect(deckRows(container).map(row => row.textContent)).toEqual([
      "bSteadyBaum📈 32.5%4W / 6L",
      "bQuickBaum📈 31.8%1W / 0L",
    ]);

    fireEvent.click(rawButton);

    expect(rawButton.getAttribute("aria-pressed")).toBe("true");
    expect(deckRows(container).map(row => row.textContent)).toEqual([
      "bQuickBaum🏆 100.0%1W / 0L",
      "bSteadyBaum📈 40.0%4W / 6L",
    ]);
    expect(getByText("Quick")).toBeTruthy();
  });
});
