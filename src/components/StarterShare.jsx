import PropTypes from "prop-types";
import { capitalize, formatPct } from "../utils/stats.js";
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
  return (
    <div className={`${styles.wrap} ${className}`}>
      <div className={styles.heading}>
        <span className={styles.title}>Startspieler</span>
        <span className={styles.total}>
          {total} {total === 1 ? "Start" : "Starts"}
        </span>
      </div>

      {total === 0 ? (
        <div className={styles.empty}>Noch kein Startspieler erfasst.</div>
      ) : (
        <>
          {/* flex-grow from the share keeps the segments proportional and
              exactly 100% wide, without rounding gaps between them. */}
          <div
            className={styles.bar}
            role="img"
            aria-label={`Startspieler verteilt auf ${total} Starts`}
          >
            {entries.map(({ player, share }) => (
              share > 0 && (
                <div
                  key={player}
                  className={styles.segment}
                  data-player={player}
                  style={{ flexGrow: share }}
                />
              )
            ))}
          </div>

          <ul className={styles.legend}>
            {entries.map(({ player, share }) => (
              <li key={player} className={styles.legendItem}>
                <span className={styles.swatch} data-player={player} />
                <span className={styles.name}>{capitalize(player)}</span>
                <span className={styles.share}>{formatPct(share, 0)}</span>
              </li>
            ))}
          </ul>
        </>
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
