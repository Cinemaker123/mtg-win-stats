import PropTypes from "prop-types";
import { capitalize } from "../utils/stats.js";
import styles from "./StarterShare.module.css";

/**
 * Who took the starting turn, as one 100%-wide line split into the pod's
 * player colours. Shares are normalised over recorded pod starts only (the
 * starter is optional, and added players stay out of pod stats), so the
 * segments always fill the whole line.
 * @param {Object} props
 * @param {Array} props.entries - starterStats(...).entries, already sorted
 * @param {number} props.total - recorded pod starts
 * @param {string} [props.className] - Caller's layout class
 */
export function StarterShare({ entries, total, className = "" }) {
  const started = entries
    .filter(entry => entry.count > 0)
    .map(entry => `${capitalize(entry.player)} ${entry.count}`)
    .join(", ");

  return (
    <div className={`${styles.wrap} ${className}`}>
      <div className={styles.title}>Startspieler</div>

      {total === 0 ? (
        <div className={styles.empty}>Noch kein Startspieler erfasst.</div>
      ) : (
        /* flex-grow from the share keeps the segments proportional and exactly
           100% wide, without rounding gaps between them. */
        <div
          className={styles.bar}
          role="img"
          aria-label={`Startspieler: ${started}`}
        >
          {entries.map(({ player, share }) => (
            share > 0 && (
              <div
                key={player}
                className={styles.segment}
                data-player={player}
                style={{ flexGrow: share }}
              >
                <span className={styles.segmentName}>{capitalize(player)}</span>
              </div>
            )
          ))}
        </div>
      )}
    </div>
  );
}

StarterShare.propTypes = {
  entries: PropTypes.arrayOf(PropTypes.shape({
    player: PropTypes.string.isRequired,
    count: PropTypes.number.isRequired,
    share: PropTypes.number.isRequired,
  })).isRequired,
  total: PropTypes.number.isRequired,
  className: PropTypes.string,
};
