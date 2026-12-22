import { useMemo, useState } from "react";
import PropTypes from "prop-types";

import { useDecksQuery, useGamesQuery } from "../data/queries.js";
import { DeckScatter } from "../components/DeckScatter.jsx";
import { PlayerAvatar } from "../components/PlayerAvatar.jsx";
import { ViewHeader } from "../components/ViewHeader.jsx";
import {
  adjustedWinRate,
  capitalize,
  combineAllDeckStats,
  formatPct,
  getWinRateTier,
  PROVEN_DECK_GAMES,
  winRate,
} from "../utils/stats.js";

import styles from "./DeckComparisonView.module.css";

const NO_GAMES = [];
const NO_DECKS = {};

export function DeckComparisonView({ onBack, isDark, onToggleDark }) {
  const [sortMode, setSortMode] = useState("adjusted");
  const [search, setSearch] = useState("");
  const [minimumGames, setMinimumGames] = useState(0);
  const [expandedDecks, setExpandedDecks] = useState(() => new Set());
  const gamesQuery = useGamesQuery();
  const decksQuery = useDecksQuery();
  const decksByPlayer = decksQuery.data ?? NO_DECKS;
  const games = gamesQuery.data ?? NO_GAMES;
  const loading = gamesQuery.isLoading || decksQuery.isLoading;
  const error = gamesQuery.isError || decksQuery.isError;

  const decks = useMemo(() => combineAllDeckStats(decksByPlayer, games)
    .filter(deck => deck.wins + deck.losses > 0)
    .map(deck => ({
      ...deck,
      player: deck.owners.length === 1 ? deck.owners[0] : "shared",
      totalGames: deck.wins + deck.losses,
      winRate: winRate(deck),
      adjusted: adjustedWinRate(deck),
    }))
    .sort((a, b) => b[sortMode === "raw" ? "winRate" : "adjusted"] - a[sortMode === "raw" ? "winRate" : "adjusted"]),
  [decksByPlayer, games, sortMode]);

  const visibleDecks = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return decks.filter(deck =>
      deck.totalGames >= minimumGames &&
      (!query || deck.name.toLocaleLowerCase().includes(query))
    );
  }, [decks, minimumGames, search]);

  const toggleDeck = (key) => {
    setExpandedDecks(current => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div className={styles.container}>
      <ViewHeader
        icon="🃏"
        title="Deckvergleich"
        onBack={onBack}
        isDark={isDark}
        onToggleDark={onToggleDark}
      />
      <div className={styles.content}>
        {loading ? (
          <div className={styles.loadingContainer}>
            <div className={styles.spinner} />
            <div className={styles.loadingText}>Lade Daten...</div>
          </div>
        ) : error ? (
          <div className={styles.loadingContainer}>
            <div className={styles.loadingText}>Fehler beim Laden.</div>
            <button
              className={styles.retryButton}
              onClick={() => {
                gamesQuery.refetch();
                decksQuery.refetch();
              }}
            >
              Erneut versuchen
            </button>
          </div>
        ) : decks.length === 0 ? (
          <div className={styles.loadingContainer}>
            <div className={styles.loadingText}>Noch keine Decks mit Spielergebnissen.</div>
          </div>
        ) : (
          <>
            <div className={styles.sortControls} role="group" aria-label="Sortierung">
              <button
                type="button"
                className={styles.sortButton}
                aria-pressed={sortMode === "raw"}
                onClick={() => setSortMode("raw")}
              >
                Winrate
              </button>
              <button
                type="button"
                className={styles.sortButton}
                aria-pressed={sortMode === "adjusted"}
                onClick={() => setSortMode("adjusted")}
              >
                Geglättet
              </button>
            </div>
            <div className={styles.filters}>
              <input
                type="search"
                className={styles.searchInput}
                value={search}
                onChange={event => setSearch(event.target.value)}
                placeholder="Deck suchen..."
                aria-label="Deck suchen"
              />
              <select
                className={styles.minimumGames}
                value={minimumGames}
                onChange={event => setMinimumGames(Number(event.target.value))}
                aria-label="Mindestanzahl Spiele"
              >
                <option value={0}>Alle Stichproben</option>
                <option value={PROVEN_DECK_GAMES}>Mindestens {PROVEN_DECK_GAMES} Spiele</option>
              </select>
            </div>
            <div className={styles.deckList}>
              {visibleDecks.length === 0 ? (
                <div className={styles.noResults}>Keine Decks für diese Suche oder diesen Filter.</div>
              ) : visibleDecks.map((deck, index) => {
                const key = deck.name.toLowerCase();
                const expanded = expandedDecks.has(key);
                const ownerRowsId = `deck-owners-${index}`;
                const displayedRate = sortMode === "raw" ? deck.winRate : deck.adjusted;
                const comparisonRate = sortMode === "raw" ? deck.adjusted : deck.winRate;
                const displayedRateLabel = sortMode === "raw" ? "Winrate" : "Geglättet";
                const comparisonRateLabel = sortMode === "raw" ? "Geglättet" : "Roh";
                const displayedTier = getWinRateTier(displayedRate);
                return (
                  <div key={key} className={styles.deckGroup}>
                    <div className={styles.deckRow}>
                      {deck.ownerStats.length > 1 ? (
                        <button
                          type="button"
                          className={styles.expandButton}
                          aria-label={`${expanded ? "Details ausblenden" : "Besitzer anzeigen"}: ${deck.name}`}
                          aria-expanded={expanded}
                          aria-controls={ownerRowsId}
                          onClick={() => toggleDeck(key)}
                        >
                          {expanded ? "▾" : "▸"}
                        </button>
                      ) : <span className={styles.expandPlaceholder} />}
                      <div className={styles.owners} aria-label={`Besitzer: ${deck.owners.join(", ")}`}>
                        {deck.owners.map(owner => (
                          <PlayerAvatar
                            key={owner}
                            player={owner}
                            flat
                            className={styles.ownerAvatar}
                          />
                        ))}
                      </div>
                      <div className={styles.deckInfo}>
                        <div className={styles.deckName}>{deck.name}</div>
                        <div className={styles.deckRecord}>
                          {deck.wins}W / {deck.losses}L · {comparisonRateLabel} {formatPct(comparisonRate)}
                        </div>
                      </div>
                      <div className={styles.winRate} data-tier={displayedTier.tier}>
                        <span className={styles.rateLabel}>{displayedRateLabel}</span>
                        {displayedTier.icon} {formatPct(displayedRate)}
                      </div>
                    </div>
                    {expanded && (
                      <div id={ownerRowsId} className={styles.ownerRows}>
                        {deck.ownerStats.map(owner => {
                          const ownerRate = winRate(owner);
                          const ownerAdjusted = adjustedWinRate(owner);
                          const ownerDisplayedRate = sortMode === "raw" ? ownerRate : ownerAdjusted;
                          const ownerComparisonRate = sortMode === "raw" ? ownerAdjusted : ownerRate;
                          const ownerDisplayedLabel = sortMode === "raw" ? "Winrate" : "Geglättet";
                          const ownerComparisonLabel = sortMode === "raw" ? "Geglättet" : "Roh";
                          const ownerTier = getWinRateTier(ownerDisplayedRate);
                          return (
                            <div key={owner.player} className={styles.ownerRow}>
                              <PlayerAvatar
                                player={owner.player}
                                flat
                                className={styles.ownerAvatar}
                              />
                              <div className={styles.ownerName}>{capitalize(owner.player)}</div>
                              <div className={styles.ownerRecord}>
                                {owner.wins}W / {owner.losses}L · {ownerComparisonLabel} {formatPct(ownerComparisonRate)}
                              </div>
                              <div className={styles.ownerWinRate} data-tier={ownerTier.tier}>
                                <span className={styles.rateLabel}>{ownerDisplayedLabel}</span>
                                {ownerTier.icon} {formatPct(ownerDisplayedRate)}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className={styles.scatterCard}>
              <DeckScatter decks={visibleDecks} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

DeckComparisonView.propTypes = {
  onBack: PropTypes.func.isRequired,
  isDark: PropTypes.bool.isRequired,
  onToggleDark: PropTypes.func.isRequired,
};
