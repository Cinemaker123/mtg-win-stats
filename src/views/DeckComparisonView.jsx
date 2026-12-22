import { useMemo } from "react";
import PropTypes from "prop-types";

import { useDecksQuery, useGamesQuery } from "../data/queries.js";
import { StatRow } from "../components/StatRow.jsx";
import { ViewHeader } from "../components/ViewHeader.jsx";
import { adjustedWinRate, combineAllDeckStats, getWinRateTier, winRate } from "../utils/stats.js";

import styles from "./DeckComparisonView.module.css";

const NO_GAMES = [];
const NO_DECKS = {};

export function DeckComparisonView({ onBack, isDark, onToggleDark }) {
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
      winRate: winRate(deck),
      adjusted: adjustedWinRate(deck),
    }))
    .sort((a, b) => b.adjusted - a.adjusted), [decksByPlayer, games]);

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
            <p className={styles.description}>
              Gleich benannte Decks aller Spieler sind zusammengefasst und nach
              bereinigter Winrate sortiert.
            </p>
            <div className={styles.deckList}>
              {decks.map(deck => (
                <StatRow
                  key={deck.name.toLowerCase()}
                  variant="deck"
                  avatar={<span className={styles.deckIcon}>🃏</span>}
                  name={deck.name}
                  meta={`${deck.players} Spieler · ${deck.wins + deck.losses} Spiele`}
                  tier={getWinRateTier(deck.winRate)}
                  winRate={deck.winRate}
                  wins={deck.wins}
                  losses={deck.losses}
                />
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
