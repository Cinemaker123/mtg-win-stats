import { useEffect } from "react";
import PropTypes from "prop-types";
import { capitalize, formatPct } from "../utils/stats.js";
import styles from "./StarterShareModal.module.css";

/**
 * Who took the starting turn, as one 100%-wide line split into the pod's
 * player colours. Shares are normalised over recorded pod starts only (the
 * starter is optional, and added players stay out of pod stats), so the
 * segments always fill the whole line.
 * @param {Object} props
 * @param {Array} props.entries - starterStats(...).entries, already sorted
 * @param {number} props.total - recorded pod starts
 * @param {Function} props.onClose - Close the dialog
 */
export function StarterShareModal({ entries, total, onClose }) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="starter-share-title"
        onClick={e => e.stopPropagation()}
      >
        <div className={styles.header}>
          <div className={styles.title} id="starter-share-title">Startspieler</div>
          <button
            type="button"
            className={styles.closeBtn}
            aria-label="Schließen"
            onClick={onClose}
          >✕</button>
        </div>

        {total === 0 ? (
          <div className={styles.empty}>
            <div>Noch kein Startspieler erfasst.</div>
            <div className={styles.emptyHint}>
              Beim Eintragen eines Spiels markiert 🎲 den Startspieler.
            </div>
          </div>
        ) : (
          <>
            {/* flex-grow from the share keeps the segments proportional and
                exactly 100% wide, without rounding gaps between them. */}
            <div
              className={styles.bar}
              role="img"
              aria-label={`Startspieler verteilt auf ${total} Spiele`}
            >
              {entries.map(({ player, share }) => (
                share > 0 && (
                  <div
                    key={player}
                    className={styles.segment}
                    data-player={player}
                    style={{ flexGrow: share }}
                    title={`${capitalize(player)}: ${formatPct(share, 0)}`}
                  />
                )
              ))}
            </div>

            <ul className={styles.legend}>
              {entries.map(({ player, count, share }) => (
                <li key={player} className={styles.legendItem}>
                  <span className={styles.swatch} data-player={player} />
                  <span className={styles.legendName}>{capitalize(player)}</span>
                  <span className={styles.legendCount}>{count}</span>
                  <span className={styles.legendShare}>{formatPct(share, 0)}</span>
                </li>
              ))}
            </ul>

            <div className={styles.footnote}>
              {total} {total === 1 ? "Spiel" : "Spiele"} mit Startspieler
            </div>
          </>
        )}
      </div>
    </div>
  );
}

StarterShareModal.propTypes = {
  entries: PropTypes.arrayOf(PropTypes.shape({
    player: PropTypes.string.isRequired,
    count: PropTypes.number.isRequired,
    share: PropTypes.number.isRequired,
  })).isRequired,
  total: PropTypes.number.isRequired,
  onClose: PropTypes.func.isRequired,
};
