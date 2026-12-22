import { useMemo, useState } from "react";
import PropTypes from "prop-types";

import { useDecksQuery, useGamesQuery } from "../data/queries.js";
import { DeckScatter } from "../components/DeckScatter.jsx";
import { PlayerAvatar } from "../components/PlayerAvatar.jsx";
import { ViewHeader } from "../components/ViewHeader.jsx";
import { adjustedWinRate, combineAllDeckStats, formatPct, getWinRateTier, winRate } from "../utils/stats.js";

import styles from "./DeckComparisonView.module.css";

const NO_GAMES = [];
const NO_DECKS = {};

export function DeckComparisonView({ onBack, isDark, onToggleDark }) {
  const [sortMode, setSortMode] = useState("adjusted");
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
      tier: getWinRateTier(winRate(deck)),
    }))
    .sort((a, b) => b[sortMode === "raw" ? "winRate" : "adjusted"] - a[sortMode === "raw" ? "winRate" : "adjusted"]),
  [decksByPlayer, games, sortMode]);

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
                Unbereinigt
              </button>
              <button
                type="button"
                className={styles.sortButton}
                aria-pressed={sortMode === "adjusted"}
                onClick={() => setSortMode("adjusted")}
              >
                Bereinigt
              </button>
            </div>
            <div className={styles.scatterCard}>
              <DeckScatter decks={decks} />
            </div>
            <div className={styles.deckList}>
              {decks.map(deck => (
                <div key={deck.name.toLowerCase()} className={styles.deckRow}>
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
                    <div className={styles.deckRecord}>{deck.wins}W / {deck.losses}L</div>
                  </div>
                  <div className={styles.winRate} data-tier={deck.tier.tier}>
                    {deck.tier.icon} {formatPct(deck.winRate)}
                  </div>
                </div>
              ))}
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
