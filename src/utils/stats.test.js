import { readFileSync, readdirSync } from "node:fs";
import { describe, it, expect } from "vitest";
import {
  winRate,
  adjustedWinRate,
  getWinRateTier,
  getDynamicStats,
  combineDeckStats,
  combineAllDeckStats,
  playerGameHistory,
  getCurrentStreak,
  getLastPlayed,
  streakDisplay,
  starterStats,
  MIN_STREAK_GAMES,
  MIN_PARTICIPANTS,
  MAX_PARTICIPANTS,
  playerSlug,
  PRIOR_GAMES,
  PRIOR_WIN_RATE,
  PLAYERS,
  formatPct,
  capitalize,
} from "./stats.js";

describe("winRate", () => {
  it("returns 0 for a deck with no games", () => {
    expect(winRate({ wins: 0, losses: 0 })).toBe(0);
  });

  it("computes wins / total", () => {
    expect(winRate({ wins: 3, losses: 1 })).toBe(0.75);
    expect(winRate({ wins: 0, losses: 4 })).toBe(0);
    expect(winRate({ wins: 4, losses: 0 })).toBe(1);
  });
});

describe("adjustedWinRate", () => {
  it("returns the prior for a deck with no games", () => {
    expect(adjustedWinRate({ wins: 0, losses: 0 })).toBe(PRIOR_WIN_RATE);
  });

  it("regresses small samples toward the 25% pod baseline", () => {
    // A lucky 2-0 must not look like a 100% deck
    const lucky = adjustedWinRate({ wins: 2, losses: 0 });
    expect(lucky).toBeCloseTo((2 + PRIOR_GAMES * PRIOR_WIN_RATE) / (2 + PRIOR_GAMES));
    expect(lucky).toBeLessThan(0.5);
  });

  it("converges to the raw win rate on large samples", () => {
    const adjusted = adjustedWinRate({ wins: 90, losses: 10 });
    expect(adjusted).toBeGreaterThan(0.8);
    expect(adjusted).toBeLessThan(0.9);
  });

  it("ranks a proven 18-2 deck above a lucky 2-0 deck", () => {
    expect(adjustedWinRate({ wins: 18, losses: 2 }))
      .toBeGreaterThan(adjustedWinRate({ wins: 2, losses: 0 }));
  });
});

describe("getWinRateTier", () => {
  it("classifies pod win rates (0-1) into tiers", () => {
    expect(getWinRateTier(0.6).tier).toBe("legendary");
    expect(getWinRateTier(0.25).tier).toBe("good");
    expect(getWinRateTier(0.5).tier).toBe("good"); // exactly 50% is not legendary
    expect(getWinRateTier(0.1).tier).toBe("struggling");
  });

  it("throws on a percentage or a NaN instead of guessing a tier", () => {
    expect(() => getWinRateTier(50)).toThrow(RangeError);
    expect(() => getWinRateTier(NaN)).toThrow(RangeError);
    expect(() => getWinRateTier(-0.1)).toThrow(RangeError);
  });
});

describe("getDynamicStats", () => {
  it("returns no stats for an empty deck list", () => {
    expect(getDynamicStats([])).toEqual([]);
  });

  it("always includes the overall win rate card", () => {
    const stats = getDynamicStats([{ name: "A", wins: 2, losses: 2 }]);
    expect(stats[0].label).toBe("Gesamt-Winrate");
    expect(stats[0].value).toBe("50%");
  });

  it("requires at least 2 games for best/worst deck cards", () => {
    const stats = getDynamicStats([{ name: "A", wins: 1, losses: 0 }]);
    expect(stats.find(s => s.label === "Bestes Deck")).toBeUndefined();
  });

  it("identifies best and worst decks", () => {
    const stats = getDynamicStats([
      { name: "Good", wins: 4, losses: 0 },
      { name: "Bad", wins: 0, losses: 4 },
    ]);
    expect(stats.find(s => s.label === "Bestes Deck").value).toBe("Good");
    expect(stats.find(s => s.label === "Ausbaufähig").value).toBe("Bad");
  });

  it("prefers a proven deck over a lucky small-sample deck", () => {
    const stats = getDynamicStats([
      { name: "Lucky", wins: 2, losses: 0 },
      { name: "Proven", wins: 18, losses: 2 },
    ]);
    expect(stats.find(s => s.label === "Bestes Deck").value).toBe("Proven");
  });
});

describe("combineDeckStats", () => {
  const legacy = [
    { name: "Fallout", wins: 1, losses: 10 },
    { name: "Daleks", wins: 1, losses: 0 },
  ];
  const games = [
    {
      id: "g1",
      playedAt: "2026-07-23T18:00:00Z",
      participants: [
        { player: "pascal", deck: "Fallout", isWinner: true },
        { player: "baum", deck: "Elves", isWinner: false },
      ],
    },
    {
      id: "g2",
      playedAt: "2026-07-23T20:00:00Z",
      participants: [
        { player: "pascal", deck: "Fallout", isWinner: false },
        { player: "baum", deck: "Elves", isWinner: true },
      ],
    },
  ];

  it("returns legacy counts unchanged when there are no games", () => {
    expect(combineDeckStats(legacy, [], "pascal")).toEqual(legacy);
  });

  it("adds game-derived wins and losses on top of the legacy baseline", () => {
    const result = combineDeckStats(legacy, games, "pascal");
    const fallout = result.find(d => d.name === "Fallout");
    expect(fallout.wins).toBe(2);   // 1 legacy + 1 game win
    expect(fallout.losses).toBe(11); // 10 legacy + 1 game loss
  });

  it("includes decks that only exist in games (deleted from registry)", () => {
    const gamesOnly = [{
      id: "g3",
      playedAt: "2026-07-23T21:00:00Z",
      participants: [{ player: "pascal", deck: "Ghosts", isWinner: true }],
    }];
    const result = combineDeckStats(legacy, gamesOnly, "pascal");
    expect(result.find(d => d.name === "Ghosts")).toEqual({ name: "Ghosts", wins: 1, losses: 0 });
  });

  it("ignores other players' participants", () => {
    const result = combineDeckStats(legacy, games, "baum");
    const elves = result.find(d => d.name === "Elves");
    expect(elves).toEqual({ name: "Elves", wins: 1, losses: 1 });
    expect(result.find(d => d.name === "Fallout").wins).toBe(1); // legacy only
  });

  it("matches deck names case-insensitively", () => {
    const g = [{
      id: "g4",
      playedAt: "2026-07-23T22:00:00Z",
      participants: [{ player: "pascal", deck: "fallout", isWinner: true }],
    }];
    const result = combineDeckStats(legacy, g, "pascal");
    expect(result.find(d => d.name === "Fallout").wins).toBe(2);
  });
});

describe("combineAllDeckStats", () => {
  it("merges a deck name with a trailing owner suffix", () => {
    const result = combineAllDeckStats({
      pascal: [{ name: "Insekten", wins: 1, losses: 0 }],
      wewy: [{ name: "Insekten (Wewy)", wins: 0, losses: 2 }],
    }, []);

    expect(result).toEqual([
      {
        name: "Insekten",
        wins: 1,
        losses: 2,
        owners: ["pascal", "wewy"],
        ownerStats: [
          { player: "pascal", wins: 1, losses: 0 },
          { player: "wewy", wins: 0, losses: 2 },
        ],
      },
    ]);
  });

  it("keeps other parenthetical deck variants distinct", () => {
    const result = combineAllDeckStats({
      pascal: [
        { name: "Insekten", wins: 1, losses: 0 },
        { name: "Insekten (Hive)", wins: 0, losses: 1 },
      ],
    }, []);

    expect(result.map(deck => deck.name)).toEqual(["Insekten", "Insekten (Hive)"]);
  });

  it("merges matching deck names across owners and combines legacy plus game counts", () => {
    const result = combineAllDeckStats({
      pascal: [{ name: "Ratten (Mary)", wins: 0, losses: 1 }],
      mary: [{ name: "ratten (mary)", wins: 2, losses: 0 }],
      baum: [{ name: "Elves", wins: 0, losses: 0 }],
    }, [
      game("2026-08-20T18:00:00Z",
        ["pascal", "RATTEN (MARY)", true],
        ["mary", "Ratten (Mary)", false],
      ),
    ]);

    expect(result).toEqual([
      {
        name: "Ratten",
        wins: 3,
        losses: 2,
        owners: ["pascal", "mary"],
        ownerStats: [
          { player: "pascal", wins: 1, losses: 1 },
          { player: "mary", wins: 2, losses: 1 },
        ],
      },
      { name: "Elves", wins: 0, losses: 0, owners: [], ownerStats: [] },
    ]);
  });

  it("includes game-only decks owned by players outside the pod", () => {
    const result = combineAllDeckStats({}, [
      game("2026-08-20T18:00:00Z", ["guest", "Dragons", true]),
    ]);
    expect(result).toEqual([
      {
        name: "Dragons",
        wins: 1,
        losses: 0,
        owners: ["guest"],
        ownerStats: [{ player: "guest", wins: 1, losses: 0 }],
      },
    ]);
  });
});

// A game with one participant per `[player, deck, isWinner]` triple.
const game = (playedAt, ...entries) => ({
  id: playedAt,
  playedAt,
  participants: entries.map(([player, deck, isWinner]) => ({ player, deck, isWinner })),
});

describe("playerGameHistory", () => {
  it("returns an empty list when there are no games", () => {
    expect(playerGameHistory([], "pascal")).toEqual([]);
  });

  it("returns an empty list for a player who has not played", () => {
    const games = [game("2026-07-23T18:00:00Z", ["baum", "Elves", true])];
    expect(playerGameHistory(games, "pascal")).toEqual([]);
  });

  it("keeps only the requested player's entry from each game", () => {
    const games = [game(
      "2026-07-23T18:00:00Z",
      ["pascal", "Fallout", true],
      ["baum", "Elves", false],
    )];
    expect(playerGameHistory(games, "pascal")).toEqual([
      { playedAt: "2026-07-23T18:00:00Z", deck: "Fallout", isWinner: true },
    ]);
  });

  it("sorts newest first regardless of input order", () => {
    const games = [
      game("2026-07-20T18:00:00Z", ["pascal", "Fallout", true]),
      game("2026-07-24T18:00:00Z", ["pascal", "Daleks", false]),
      game("2026-07-22T18:00:00Z", ["pascal", "Elves", true]),
    ];
    expect(playerGameHistory(games, "pascal").map(h => h.deck))
      .toEqual(["Daleks", "Elves", "Fallout"]);
  });
});

describe("getCurrentStreak", () => {
  it("returns null when the player has no games", () => {
    expect(getCurrentStreak([], "pascal")).toBeNull();
    expect(getCurrentStreak([game("2026-07-23T18:00:00Z", ["baum", "Elves", true])], "pascal"))
      .toBeNull();
  });

  it("counts consecutive wins from the most recent game", () => {
    const games = [
      game("2026-07-20T18:00:00Z", ["pascal", "Fallout", false]),
      game("2026-07-21T18:00:00Z", ["pascal", "Fallout", true]),
      game("2026-07-22T18:00:00Z", ["pascal", "Elves", true]),
    ];
    expect(getCurrentStreak(games, "pascal")).toEqual({ type: "win", count: 2 });
  });

  it("counts consecutive losses from the most recent game", () => {
    const games = [
      game("2026-07-21T18:00:00Z", ["pascal", "Fallout", true]),
      game("2026-07-22T18:00:00Z", ["pascal", "Elves", false]),
      game("2026-07-23T18:00:00Z", ["pascal", "Elves", false]),
    ];
    expect(getCurrentStreak(games, "pascal")).toEqual({ type: "loss", count: 2 });
  });

  it("resets to 1 when the latest game breaks the streak", () => {
    const games = [
      game("2026-07-20T18:00:00Z", ["pascal", "Fallout", true]),
      game("2026-07-21T18:00:00Z", ["pascal", "Fallout", true]),
      game("2026-07-22T18:00:00Z", ["pascal", "Elves", false]),
    ];
    expect(getCurrentStreak(games, "pascal")).toEqual({ type: "loss", count: 1 });
  });

  it("uses recency, not input order", () => {
    const games = [
      game("2026-07-22T18:00:00Z", ["pascal", "Elves", true]),
      game("2026-07-24T18:00:00Z", ["pascal", "Daleks", false]),
      game("2026-07-23T18:00:00Z", ["pascal", "Fallout", true]),
    ];
    expect(getCurrentStreak(games, "pascal")).toEqual({ type: "loss", count: 1 });
  });

  it("ignores games the player did not take part in", () => {
    const games = [
      game("2026-07-22T18:00:00Z", ["pascal", "Fallout", true]),
      game("2026-07-23T18:00:00Z", ["baum", "Elves", false]),
      game("2026-07-24T18:00:00Z", ["pascal", "Fallout", true]),
    ];
    expect(getCurrentStreak(games, "pascal")).toEqual({ type: "win", count: 2 });
  });
});

describe("getLastPlayed", () => {
  it("returns null when the player has no games", () => {
    expect(getLastPlayed([], "pascal")).toBeNull();
    expect(getLastPlayed([game("2026-07-23T18:00:00Z", ["baum", "Elves", true])], "pascal"))
      .toBeNull();
  });

  it("returns the deck and date of the most recent game", () => {
    const games = [
      game("2026-07-20T18:00:00Z", ["pascal", "Fallout", true]),
      game("2026-07-24T18:00:00Z", ["pascal", "Daleks", false]),
      game("2026-07-22T18:00:00Z", ["pascal", "Elves", true]),
    ];
    expect(getLastPlayed(games, "pascal"))
      .toEqual({ deck: "Daleks", playedAt: "2026-07-24T18:00:00Z" });
  });
});

describe("starterStats", () => {
  // A game whose starter is `starter` (null = nobody recorded one).
  const starterGame = (starter, players = PLAYERS) => ({
    id: `${starter}-${players.join("-")}`,
    playedAt: "2026-07-23T18:00:00Z",
    participants: players.map(player => ({
      player,
      deck: "Deck",
      isWinner: false,
      isStarter: player === starter,
    })),
  });

  it("zero-fills every pod player when there are no games", () => {
    const { entries, total } = starterStats([]);
    expect(total).toBe(0);
    expect(entries.map(e => e.player)).toEqual(PLAYERS);
    expect(entries.every(e => e.count === 0 && e.share === 0)).toBe(true);
  });

  it("counts starts and normalises shares over recorded starts", () => {
    const games = [
      starterGame("baum"),
      starterGame("baum"),
      starterGame("mary"),
      starterGame("pascal"),
      starterGame(null), // optional: a game without a recorded starter
    ];
    const { entries, total } = starterStats(games);

    expect(total).toBe(4);
    expect(entries.map(e => [e.player, e.count, e.share])).toEqual([
      ["baum", 2, 0.5],
      // Equal counts keep pod order.
      ["mary", 1, 0.25],
      ["pascal", 1, 0.25],
      ["wewy", 0, 0],
    ]);
    expect(entries.reduce((s, e) => s + e.share, 0)).toBe(1);
  });

  it("ignores a starter who is not in the pod", () => {
    const games = [
      starterGame("gast", [...PLAYERS, "gast"]),
      starterGame(null),
    ];
    const { entries, total } = starterStats(games);
    expect(total).toBe(0);
    expect(entries.every(e => e.count === 0)).toBe(true);
  });
});

describe("streakDisplay", () => {
  it("returns null without a streak", () => {
    expect(streakDisplay(null)).toBeNull();
  });

  it("returns null below the display threshold", () => {
    expect(streakDisplay({ type: "win", count: MIN_STREAK_GAMES - 1 })).toBeNull();
  });

  it("hides a common short loss streak (needs 4 in a 4-player pod)", () => {
    expect(streakDisplay({ type: "loss", count: 3 })).toBeNull();
  });

  it("describes a win streak", () => {
    expect(streakDisplay({ type: "win", count: MIN_STREAK_GAMES })).toEqual({
      icon: "🔥",
      tier: "good",
      noun: "Siege",
    });
  });

  it("describes a loss streak", () => {
    expect(streakDisplay({ type: "loss", count: 4 })).toEqual({
      icon: "🥀",
      tier: "struggling",
      noun: "Niederlagen",
    });
  });
});

describe("player palette in theme.css", () => {
  const css = readFileSync(new URL("../styles/theme.css", import.meta.url), "utf8");

  it("gives every pod player their own rule", () => {
    for (const player of PLAYERS) {
      expect(css).toContain(`[data-player="${player}"]`);
    }
  });

  it("keeps the bare fallback rule that covers added players", () => {
    // Without this rule a player outside the pod renders with no colour at
    // all. It must stay above the per-player rules so they override it.
    expect(css).toMatch(/\[data-player\]\s*\{[^}]*--player-accent/);
    expect(css).toMatch(/\[data-player\]\s*\{[^}]*--player-gradient/);
  });

  it("holds no colour literal in any JavaScript file", () => {
    // theme.css is the only home for a colour. A hex or rgba() in JS means
    // someone bypassed the data-player / data-tier hooks, and that value can
    // then drift from the palette without anything failing.
    const root = new URL("../", import.meta.url);
    const files = readdirSync(root, { recursive: true })
      .filter(f => /\.jsx?$/.test(f) && !/\.test\.jsx?$/.test(f));
    const offenders = files.filter(f =>
      /#[0-9a-fA-F]{3,8}["'`]|rgba?\(/.test(readFileSync(new URL(f, root), "utf8")));
    expect(offenders).toEqual([]);
  });

  it("resolves every win-rate tier", () => {
    for (const tier of ["good", "legendary"]) {
      expect(css).toContain(`[data-tier="${tier}"]`);
    }
    expect(css).toMatch(/\[data-tier\]\s*\{[^}]*--tier-color/);
  });
});

describe("useRealtimeSync cache invalidation", () => {
  it("invalidates both caches when a deck changes", () => {
    // A deck rename touches the decks table, and the games list shows the live
    // deck name through its join, so a decks change must refresh both keys.
    // Scan the source, not a mocked import.
    const src = readFileSync(new URL("../data/useRealtimeSync.js", import.meta.url), "utf8");
    const line = src.match(/decks:\s*\[([^\]]*(?:\][^\]]*)*)\]/);
    expect(line).not.toBeNull();
    expect(line[1]).toContain("games");
    expect(line[1]).toContain("decks");
  });
});

describe("pod size bounds", () => {
  it("allows at least two participants and fits a fifth player", () => {
    expect(MIN_PARTICIPANTS).toBe(2);
    // The grid grows on demand, so a fifth (or sixth) player must fit without
    // freeing a slot first.
    expect(MAX_PARTICIPANTS).toBeGreaterThanOrEqual(5);
  });
});

describe("playerSlug", () => {
  it("collapses inner whitespace and lowercases so variants match", () => {
    expect(playerSlug("Mary  Jane")).toBe("mary jane");
    expect(playerSlug("  mary jane ")).toBe("mary jane");
    expect(playerSlug("Mary\tJane")).toBe("mary jane");
  });
});

describe("formatPct", () => {
  it("renders a 0-1 rate as a percentage with one decimal by default", () => {
    expect(formatPct(0.429)).toBe("42.9%");
    expect(formatPct(1)).toBe("100.0%");
    expect(formatPct(0)).toBe("0.0%");
  });

  it("honours a custom digit count", () => {
    expect(formatPct(0.5, 0)).toBe("50%");
    expect(formatPct(0.12345, 2)).toBe("12.35%");
  });
});

describe("capitalize", () => {
  it("upper-cases the first letter of a lowercase slug", () => {
    expect(capitalize("baum")).toBe("Baum");
    expect(capitalize("mary")).toBe("Mary");
  });

  it("leaves an already-capitalized name unchanged", () => {
    expect(capitalize("Pascal")).toBe("Pascal");
  });

  it("does not choke on an empty string", () => {
    expect(capitalize("")).toBe("");
  });
});

describe("getDynamicStats — player game cards", () => {
  it("appends last-played and streak cards for a player's recent games", () => {
    const games = [
      game("2026-07-23T18:00:00Z", ["pascal", "Fallout", true]),
      game("2026-07-24T18:00:00Z", ["pascal", "Daleks", true]),
    ];
    const cards = getDynamicStats([], games, "pascal");

    const lastPlayed = cards.find((c) => c.label === "Zuletzt gespielt");
    expect(lastPlayed?.value).toBe("Daleks"); // newest game wins

    const streak = cards.find((c) => c.label === "Serie");
    expect(streak?.value).toBe("2 Siege in Folge");
  });

  it("omits the game cards when no player is given", () => {
    const games = [game("2026-07-23T18:00:00Z", ["pascal", "Fallout", true])];
    const cards = getDynamicStats([], games);
    expect(cards.find((c) => c.label === "Zuletzt gespielt")).toBeUndefined();
    expect(cards.find((c) => c.label === "Serie")).toBeUndefined();
  });
});
