import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { addGame, updateGame } from "../supabaseClient.js";
import { useDecksQuery } from "../data/queries.js";
import { useAddDeck } from "../data/mutations.js";
import { PLAYERS, MIN_PARTICIPANTS, MAX_PARTICIPANTS, capitalize } from "../utils/stats.js";
import { AddPlayer } from "./AddPlayer.jsx";
import { PlayerAvatar } from "./PlayerAvatar.jsx";
import styles from "./NewGameModal.module.css";

/**
 * Format an ISO timestamp for a datetime-local input
 * @param {string} iso - ISO timestamp
 * @returns {string} - YYYY-MM-DDTHH:mm in local time
 */
function toLocalInputValue(iso) {
  const d = new Date(iso);
  const pad = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * The form as it looks when the modal opens: every participant in create mode,
 * the recorded line-up in edit mode.
 * @param {Object|null} editGame - game being edited (null = create mode)
 * @returns {{participants: Array, deckByPlayer: Object, winner: string|null, startingPlayer: string|null, playedAt: string}}
 */
function initialFormState(editGame) {
  const entries = editGame ? editGame.participants : [];
  return {
    // Fixed-length seats (null = empty) so removing a player leaves a hole in
    // place instead of shifting everyone toward the last cell.
    participants: Array.from(
      { length: MAX_PARTICIPANTS },
      (_, i) => (editGame ? entries.map(p => p.player) : PLAYERS)[i] ?? null
    ),
    deckByPlayer: Object.fromEntries(entries.map(p => [p.player, p.deck])),
    winner: entries.find(p => p.isWinner)?.player ?? null,
    startingPlayer: entries.find(p => p.isStartingPlayer)?.player ?? null,
    playedAt: toLocalInputValue(editGame ? editGame.playedAt : new Date().toISOString()),
  };
}

/**
 * Shallow equality for the player → deck map.
 * @param {Object} a - first map
 * @param {Object} b - second map
 * @returns {boolean} - true if both hold the same keys and values
 */
function sameDeckMap(a, b) {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => a[k] === b[k]);
}

/**
 * Modal for entering a game (five-seat player grid) — create and edit mode.
 * Tap a player cell to crown the winner (player-colored border + 👑).
 * Participants can be removed (✕, down to 2) and re-added via empty slots.
 * Decks are picked per player; "＋ Neues Deck" quick-adds to the registry.
 * @param {Object} props
 * @param {Object|null} props.editGame - Game to edit (null = create mode)
 * @param {Function} props.onClose - Close without saving
 * @param {Function} props.onSaved - Called with a toast message after saving
 * @param {Function|null} props.onDelete - Edit mode: delete handler for the game
 */
export function NewGameModal({ editGame = null, onClose, onSaved, onDelete = null }) {
  // Shared with Global Stats through the ["decks"] cache, so opening the modal
  // costs no extra query.
  const { data: decksByPlayer = {}, isLoading: decksLoading, isError } = useDecksQuery();
  const decksError = isError ? "Fehler beim Laden. Bitte erneut versuchen." : null;
  const addDeck = useAddDeck();
  // Snapshot of the opening state, kept for the untouched-form check below
  const [initial] = useState(() => initialFormState(editGame));
  const [participants, setParticipants] = useState(initial.participants);
  const [deckByPlayer, setDeckByPlayer] = useState(initial.deckByPlayer);
  const [winner, setWinner] = useState(initial.winner);
  const [startingPlayer, setStartingPlayer] = useState(initial.startingPlayer);
  const [playedAt, setPlayedAt] = useState(initial.playedAt);
  const [addingDeckFor, setAddingDeckFor] = useState(null);
  const [newDeckName, setNewDeckName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  // Keyed on the players table via the ["decks"] query, so anyone added through
  // "Neuer Spieler" can be picked here; the pod is listed first.
  const knownPlayers = Object.keys(decksByPlayer);
  const availablePlayers = [
    ...PLAYERS.filter(p => knownPlayers.includes(p)),
    ...knownPlayers.filter(p => !PLAYERS.includes(p)),
  ].filter(p => !participants.includes(p));
  const seatedPlayers = participants.filter(Boolean);
  // The one empty seat that carries the "Neuer Spieler" button, so it shows
  // once and always in the topmost free cell.
  const firstEmptyIndex = participants.indexOf(null);

  // Every field lives in local state and the modal is unmounted on close, so
  // dismissing it discards the entry with no undo. Comparing against the
  // opening snapshot means no handler has to remember to flag itself dirty.
  const isDirty =
    addingDeckFor !== null ||
    newDeckName !== "" ||
    winner !== initial.winner ||
    startingPlayer !== initial.startingPlayer ||
    playedAt !== initial.playedAt ||
    participants.some((p, i) => p !== initial.participants[i]) ||
    !sameDeckMap(deckByPlayer, initial.deckByPlayer);

  // Backdrop tap and Escape only close an untouched form; once something has
  // been entered, "Abbrechen" is the one way out (an explicit, undoable click).
  const closeIfUntouched = () => {
    if (!isDirty) onClose();
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !isDirty) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDirty, onClose]);

  const removeParticipant = (player) => {
    setParticipants(ps => ps.map(p => (p === player ? null : p)));
    setDeckByPlayer(d => {
      const next = { ...d };
      delete next[player];
      return next;
    });
    setWinner(w => (w === player ? null : w));
    setStartingPlayer(p => (p === player ? null : p));
  };

  // Seat a player in a specific cell — the ＋ Spieler select fills its own
  // slot so a pick never jumps to a different empty seat.
  const seatPlayer = (slot, player) => {
    if (!player) return;
    setParticipants(ps => {
      if (ps.includes(player)) return ps;
      const next = [...ps];
      next[slot] = player;
      return next;
    });
  };

  // Seat a player in the topmost free cell — used for a just-created player,
  // whose button lives in that same cell.
  const addParticipant = (player) => {
    if (!player) return;
    setParticipants(ps => {
      if (ps.includes(player)) return ps;
      const i = ps.indexOf(null);
      return i === -1 ? ps : ps.map((p, idx) => (idx === i ? player : p));
    });
  };

  // A player added mid-entry is almost always meant for this game, so take a
  // free slot straight away. The useRealtimeSync players-table subscription
  // refetches the registry on its own, so no manual reload is needed here.
  const handlePlayerAdded = (slug) => {
    addParticipant(slug);
  };

  const quickAddDeck = async (player) => {
    const name = newDeckName.trim();
    if (!name) return;
    // Already in registry (any casing): just select it
    const existing = (decksByPlayer[player] || []).find(
      d => d.name.toLowerCase() === name.toLowerCase()
    );
    if (existing) {
      setDeckByPlayer(d => ({ ...d, [player]: existing.name }));
      setAddingDeckFor(null);
      setNewDeckName("");
      return;
    }
    try {
      // The mutation inserts the deck into the ["decks"] cache, so `save`
      // below can resolve each participant's deck_id from it.
      await addDeck.mutateAsync({ player, name });
      setDeckByPlayer(d => ({ ...d, [player]: name }));
      setAddingDeckFor(null);
      setNewDeckName("");
    } catch (e) {
      console.error("Quick-add deck failed:", e);
      setError("Deck konnte nicht angelegt werden.");
    }
  };

  const isValid =
    seatedPlayers.length >= MIN_PARTICIPANTS &&
    winner !== null &&
    (startingPlayer !== null || (editGame && initial.startingPlayer === null)) &&
    (startingPlayer === null || seatedPlayers.includes(startingPlayer)) &&
    seatedPlayers.every(p => deckByPlayer[p]);

  const save = async () => {
    if (!isValid || saving) return;
    setSaving(true);
    setError(null);
    const payload = {
      playedAt: new Date(playedAt).toISOString(),
      participants: seatedPlayers.map(p => {
        const deckName = deckByPlayer[p];
        const deckId = (decksByPlayer[p] || []).find(d => d.name === deckName)?.id ?? null;
        return {
          player: p,
          deck: deckName,
          deckId,
          isWinner: p === winner,
          isStartingPlayer: p === startingPlayer,
        };
      }),
    };
    try {
      if (editGame) {
        await updateGame(editGame.id, payload);
        onSaved("✅ Spiel aktualisiert");
      } else {
        await addGame(payload);
        onSaved("✅ Spiel gespeichert");
      }
    } catch (e) {
      console.error("Saving game failed:", e);
      setError("Speichern fehlgeschlagen.");
      setSaving(false);
    }
  };

  return (
    <div className={styles.overlay} onClick={closeIfUntouched}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>
        <div className={styles.title}>{editGame ? "Spiel bearbeiten" : "Neues Spiel"}</div>
        <div className={styles.hint}>Tippe ein Feld für den Gewinner 👑 und markiere, wer zuerst dran war.</div>

        {(error || decksError) && (
          <div className={styles.error}>{error || decksError}</div>
        )}

        {decksLoading ? (
          <div className={styles.loading}>Lade Decks...</div>
        ) : (
          <>
            {editGame && (
              <input
                type="datetime-local"
                value={playedAt}
                onChange={e => setPlayedAt(e.target.value)}
                className={styles.dateInput}
              />
            )}

            <div className={styles.grid}>
              {participants.map((player, slot) => {
                if (!player) {
                  return (
                    <div key={`empty-${slot}`} className={styles.emptyCell}>
                      {availablePlayers.length > 0 && (
                        <select
                          className={styles.deckSelect}
                          value=""
                          onChange={e => seatPlayer(slot, e.target.value)}
                        >
                          <option value="">＋ Spieler</option>
                          {availablePlayers.map(p => (
                            <option key={p} value={p}>{capitalize(p)}</option>
                          ))}
                        </select>
                      )}
                      {/* One button, in the topmost free cell, and never when
                          the grid is full — a new player would have nowhere to
                          go. */}
                      {slot === firstEmptyIndex && (
                        <AddPlayer knownPlayers={knownPlayers} onAdded={handlePlayerAdded} />
                      )}
                    </div>
                  );
                }
                const isWinner = winner === player;
                const decks = [...(decksByPlayer[player] || [])].sort(
                  (a, b) => (b.wins + b.losses) - (a.wins + a.losses)
                );
                const currentDeck = deckByPlayer[player];
                const deckMissing = currentDeck && !decks.some(d => d.name === currentDeck);
                return (
                  <div
                    key={player}
                    className={`${styles.cell} ${isWinner ? styles.cellWinner : ""}`}
                    data-player={player}
                    style={{ "--accent": "var(--player-accent)" }}
                    onClick={() => setWinner(isWinner ? null : player)}
                  >
                    <button
                      className={styles.removeBtn}
                      title="Teilnehmer entfernen"
                      aria-label={`${capitalize(player)} entfernen`}
                      onClick={e => {
                        e.stopPropagation();
                        removeParticipant(player);
                      }}
                    >✕</button>
                    {isWinner && <span className={styles.crown}>👑</span>}

                    <div className={styles.playerRow}>
                      <PlayerAvatar player={player} className={styles.avatar} />
                      <span className={styles.playerName}>{capitalize(player)}</span>
                    </div>

                    <button
                      type="button"
                      className={`${styles.startingPlayerButton} ${startingPlayer === player ? styles.startingPlayerSelected : ""}`}
                      aria-pressed={startingPlayer === player}
                      onClick={e => {
                        e.stopPropagation();
                        setStartingPlayer(player);
                      }}
                    >
                      {startingPlayer === player ? "▶ Startet zuerst" : "▶ Start"}
                    </button>

                    {addingDeckFor === player ? (
                      <div className={styles.quickAddRow} onClick={e => e.stopPropagation()}>
                        <input
                          autoFocus
                          value={newDeckName}
                          onChange={e => setNewDeckName(e.target.value)}
                          onKeyDown={e => e.key === "Enter" && quickAddDeck(player)}
                          placeholder="Deckname..."
                          className={styles.quickAddInput}
                        />
                        <button className={styles.quickAddOk} onClick={() => quickAddDeck(player)}>
                          OK
                        </button>
                      </div>
                    ) : (
                      <div onClick={e => e.stopPropagation()}>
                        <select
                          className={styles.deckSelect}
                          value={currentDeck || ""}
                          onChange={e => setDeckByPlayer(d => ({ ...d, [player]: e.target.value }))}
                        >
                          <option value="">Deck wählen...</option>
                          {decks.map(d => (
                            <option key={d.name} value={d.name}>{d.name}</option>
                          ))}
                          {deckMissing && (
                            <option value={currentDeck}>{currentDeck}</option>
                          )}
                        </select>
                        <button
                          className={styles.quickAdd}
                          onClick={() => {
                            setAddingDeckFor(player);
                            setNewDeckName("");
                          }}
                        >＋ Neues Deck</button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className={styles.actions}>
              {editGame && onDelete && (
                <button className={styles.deleteGameBtn} onClick={() => onDelete(editGame)}>
                  Löschen
                </button>
              )}
              <button className={styles.cancelButton} onClick={onClose}>
                Abbrechen
              </button>
              <button className={styles.saveButton} disabled={!isValid || saving} onClick={save}>
                {saving ? "Speichere..." : "Spiel speichern"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

NewGameModal.propTypes = {
  editGame: PropTypes.shape({
    id: PropTypes.string.isRequired,
    playedAt: PropTypes.string.isRequired,
    participants: PropTypes.arrayOf(PropTypes.shape({
      player: PropTypes.string.isRequired,
      deck: PropTypes.string.isRequired,
      isWinner: PropTypes.bool.isRequired,
      isStartingPlayer: PropTypes.bool,
    })).isRequired,
  }),
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
  onDelete: PropTypes.func,
};
