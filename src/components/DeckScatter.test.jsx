// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { DeckScatter } from "./DeckScatter.jsx";

afterEach(cleanup);

const deck = (name, owners) => ({
  name,
  owners,
  player: owners.length === 1 ? owners[0] : "shared",
  wins: 1,
  losses: 1,
  totalGames: 2,
  winRate: 0.5,
});

describe("DeckScatter owner colors", () => {
  it("renders a two-owner deck as two colored halves with one hit target", () => {
    const { container } = render(<DeckScatter decks={[deck("Insekten", ["baum", "wewy"])]} />);
    const slices = container.querySelectorAll('path[data-player]');

    expect([...slices].map(slice => slice.getAttribute("data-player"))).toEqual(["baum", "wewy"]);
    expect([...slices].every(slice => slice.getAttribute("fill") === "var(--player-accent)")).toBe(true);
    expect(container.querySelectorAll('circle[role="button"]')).toHaveLength(1);
  });

  it("renders three equal owner wedges for a three-owner deck", () => {
    const { container } = render(
      <DeckScatter decks={[deck("Dragons", ["baum", "mary", "wewy"])]} />
    );
    const slices = container.querySelectorAll('path[data-player]');

    expect([...slices].map(slice => slice.getAttribute("data-player")))
      .toEqual(["baum", "mary", "wewy"]);
    expect([...slices].every(slice => slice.getAttribute("d").includes(" A 5 5 "))).toBe(true);
  });
});
