import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { addGame, updateGame } from "../supabaseClient.js";
import { useDecksQuery } from "../data/queries.js";
import { useAddDeck } from "../data/mutations.js";
import { PLAYERS, MIN_PARTICIPANTS, MAX_PARTICIPANTS, capitalize } from "../utils/stats.js";
import { AddPlayer } from "./AddPlayer.jsx";
import { PlayerAvatar } from "./PlayerAvatar.jsx";
import styles from "./NewGameModal.module.css";

const OTHER_PLAYER_DECK_OPTION = "__other_player_deck__";

function borrowedDeckOwner(deckName, knownPlayers) {
  const suffix = deckName.match(/\s+\(([^()]+)\)$/);
  if (!suffix) return null;
  return knownPlayers.find(player => capitalize(player).toLowerCase() === suffix[1].trim().toLowerCase()) ?? null;
}

function displayDeckName(deckName, knownPlayers) {
  const owner = borrowedDeckOwner(deckName, knownPlayers);
  return owner ? deckName.replace(/\s+\([^()]+\)$/, "") : deckName;
}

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
 * @returns {{participants: Array, deckByPlayer: Object, winner: string|null, starter: string|null, playedAt: string}}
 */
function initialFormState(editGame) {
  const entries = editGame ? editGame.participants : [];
  return {
    // Null marks an empty seat, so removing a player leaves a hole in place
    // instead of shifting everyone toward the last cell. Trailing holes are
    // trimmed on remove; the next free seat is derived at render time.
    participants: editGame ? entries.map(p => p.player) : [...PLAYERS],
    deckByPlayer: Object.fromEntries(entries.map(p => [p.player, p.deck])),
    winner: entries.find(p => p.isWinner)?.player ?? null,
    starter: entries.find(p => p.isStarter)?.player ?? null,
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
 * Modal for entering a game (2-column player grid) — create and edit mode.
 * Tap a player cell to crown the winner (player-colored border + 👑); the
 * small dice toggle marks the starting player independently of the winner.
 * Participants can be removed (✕, down to 2) and re-added via the free seat,
 * which is always available until the cap.
 * Decks are picked per player; decks borrowed from another player are copied
 * to the participant's registry with the original owner's name appended.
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
  const [starter, setStarter] = useState(initial.starter);
  const [playedAt, setPlayedAt] = useState(initial.playedAt);
  const [addingDeckFor, setAddingDeckFor] = useState(null);
  const [choosingOtherDeckFor, setChoosingOtherDeckFor] = useState(null);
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
  // Always leave one free seat (until the cap) so a fifth player can be added
  // without first removing someone. The extra seat is derived, not stored, so
  // seating a player in it appends to `participants`.
  const seats =
    participants.includes(null) || seatedPlayers.length >= MAX_PARTICIPANTS
      ? participants
      : [...participants, null];
  // The one empty seat that carries the "Neuer Spieler" button, so it shows
  // once and always in the topmost free cell.
  const firstEmptyIndex = seats.indexOf(null);

  // Every field lives in local state and the modal is unmounted on close, so
  // dismissing it discards the entry with no undo. Comparing against the
  // opening snapshot means no handler has to remember to flag itself dirty.
  const isDirty =
    addingDeckFor !== null ||
    choosingOtherDeckFor !== null ||
    newDeckName !== "" ||
    winner !== initial.winner ||
    starter !== initial.starter ||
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
    setParticipants(ps => {
      const next = ps.map(p => (p === player ? null : p));
      // Trim trailing holes; the derived free seat below takes over as the
      // place to add the next player.
      while (next.length && next[next.length - 1] === null) next.pop();
      return next;
    });
    setDeckByPlayer(d => {
      const next = { ...d };
      delete next[player];
      return next;
    });
    setWinner(w => (w === player ? null : w));
    setStarter(s => (s === player ? null : s));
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
      if (i !== -1) return ps.map((p, idx) => (idx === i ? player : p));
      // No hole left: the "Neuer Spieler" button sits in the derived free
      // seat, so append to the line-up instead of dropping the pick.
      return ps.length < MAX_PARTICIPANTS ? [...ps, player] : ps;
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

  const selectOtherDeck = async (player, optionValue) => {
    let source;
    try {
      const [owner, deckKey] = JSON.parse(optionValue);
      const deck = (decksByPlayer[owner] || []).find(d => (d.id ?? d.name) === deckKey);
      if (!deck) throw new Error("Selected source deck was not found");
      source = { owner, deck };
    } catch (e) {
      console.error("Could not resolve other player's deck:", e);
      setError("Deck konnte nicht gefunden werden.");
      return;
    }

    const name = `${source.deck.name} (${capitalize(source.owner)})`;
    const existing = (decksByPlayer[player] || []).find(
      deck => deck.name.toLowerCase() === name.toLowerCase()
    );
    if (existing) {
      setDeckByPlayer(decks => ({ ...decks, [player]: existing.name }));
      setChoosingOtherDeckFor(null);
      setError(null);
      return;
    }

    try {
      await addDeck.mutateAsync({ player, name });
      setDeckByPlayer(decks => ({ ...decks, [player]: name }));
      setChoosingOtherDeckFor(null);
      setError(null);
    } catch (e) {
      console.error("Copy other player's deck failed:", e);
      setError("Deck konnte nicht übernommen werden.");
    }
  };

  const handleDeckSelection = (player, value) => {
    if (value === OTHER_PLAYER_DECK_OPTION) {
      setError(null);
      setChoosingOtherDeckFor(player);
      return;
    }
    setDeckByPlayer(decks => ({ ...decks, [player]: value }));
  };

  const isValid =
    seatedPlayers.length >= MIN_PARTICIPANTS &&
    winner !== null &&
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
          isStarter: p === starter,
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
              {seats.map((player, slot) => {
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
                const isStarter = starter === player;
                const decks = [...(decksByPlayer[player] || [])].sort(
                  (a, b) => (b.wins + b.losses) - (a.wins + a.losses)
                );
                const ownDecks = decks.filter(deck => !borrowedDeckOwner(deck.name, knownPlayers));
                const borrowedDecks = decks.filter(deck => borrowedDeckOwner(deck.name, knownPlayers));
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

                    <div className={styles.playerRow}>
                      <PlayerAvatar player={player} className={styles.avatar} />
                      {isWinner && <span className={styles.crown}>👑</span>}
                      <span className={styles.playerName}>{capitalize(player)}</span>
                      <button
                        type="button"
                        className={`${styles.startBtn} ${isStarter ? styles.startBtnActive : ""}`}
                        title="Startspieler"
                        aria-label={`${capitalize(player)} als Startspieler`}
                        aria-pressed={isStarter}
                        onClick={e => {
                          e.stopPropagation();
                          setStarter(s => (s === player ? null : player));
                        }}
                      >🎲</button>
                    </div>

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
                    ) : choosingOtherDeckFor === player ? (
                      <div onClick={e => e.stopPropagation()}>
                        <select
                          className={styles.deckSelect}
                          aria-label={`Deck eines anderen Spielers für ${capitalize(player)}`}
                          value=""
                          onChange={e => selectOtherDeck(player, e.target.value)}
                        >
                          <option value="">Deck eines anderen Spielers wählen...</option>
                          {knownPlayers
                            .filter(owner => owner !== player && (decksByPlayer[owner] || [])
                              .some(deck => !/[()]/.test(deck.name)))
                            .map(owner => (
                              <optgroup key={owner} label={`＋ ${capitalize(owner)}`}>
                                {(decksByPlayer[owner] || [])
                                  .filter(deck => !/[()]/.test(deck.name))
                                  .map(deck => (
                                  <option
                                    key={deck.id ?? `${owner}-${deck.name}`}
                                    value={JSON.stringify([owner, deck.id ?? deck.name])}
                                  >
                                    {deck.name}
                                  </option>
                                  ))}
                              </optgroup>
                            ))}
                        </select>
                        <button
                          type="button"
                          className={styles.quickAdd}
                          onClick={() => setChoosingOtherDeckFor(null)}
                        >
                          ← Eigenes Deck
                        </button>
                      </div>
                    ) : (
                      <div onClick={e => e.stopPropagation()}>
                        <select
                          className={styles.deckSelect}
                          aria-label={`${capitalize(player)}-Deck`}
                          value={currentDeck || ""}
                          onChange={e => handleDeckSelection(player, e.target.value)}
                        >
                          <option value="">Deck wählen...</option>
                          {ownDecks.length > 0 && (
                            <optgroup label="Eigene Decks">
                              {ownDecks.map(deck => (
                                <option key={deck.name} value={deck.name}>{deck.name}</option>
                              ))}
                            </optgroup>
                          )}
                          {borrowedDecks.length > 0 && (
                            <optgroup label="Geliehene Decks">
                              {borrowedDecks.map(deck => (
                                <option key={deck.name} value={deck.name}>
                                  {displayDeckName(deck.name, knownPlayers)}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {deckMissing && (
                            <option value={currentDeck}>{currentDeck}</option>
                          )}
                          <option value={OTHER_PLAYER_DECK_OPTION}>＋ Deck eines anderen Spielers</option>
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
      isStarter: PropTypes.bool,
    })).isRequired,
  }),
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
  onDelete: PropTypes.func,
};
