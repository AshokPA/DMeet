/** Speech needed before the big tile switches (on top of the media server's ~0.5 s talking window). */
export const CONFIRM_MS = 500;
/** The shortest time a speaker stays on the big tile, so it doesn't flicker. */
export const MIN_HOLD_MS = 2000;

export interface SpeakerState {
  /** Who is on the big tile in speaker view. */
  shownId: string | null;
  /** When they were put there. */
  shownAt: number;
  /** Nobody has spoken yet: shownId is a stand-in (someone with video, else the first person). */
  fallback: boolean;
  /** Recent speakers, newest first (at most 3): where to go back to when the shown one leaves. */
  history: string[];
  /** Someone else who spoke long enough and waits for the hold time to end. */
  confirmedId: string | null;
}

export interface SpeakerInput {
  localId: string | null;
  /** Everyone here (you included). */
  present: ReadonlySet<string>;
  /** The SDK's active speaker: the last person to start talking. */
  activeId: string | null;
  /** They're talking right now (and not muted). */
  activeSpeaking: boolean;
  /** When they started this time (the platform's clock). */
  activeSince: number;
  /** Stand-ins while nobody has spoken: the first other person with their camera on, and the first other person. */
  firstWithVideo: string | null;
  firstRemote: string | null;
}

export const INITIAL_SPEAKER: SpeakerState = { shownId: null, shownAt: 0, fallback: true, history: [], confirmedId: null };
const HISTORY = 3;

/**
 * Who speaker view shows, held so the big tile doesn't jump around. Never you (you see the room). The
 * first speaker shows at once; after that someone new needs CONFIRM_MS of speech and the current one at
 * least MIN_HOLD_MS on screen. Silence keeps the last speaker. Pure: time comes in as `now`, and
 * `recheckAt` says when to call again because something is pending.
 */
export function nextStageSpeaker(prev: SpeakerState, input: SpeakerInput, now: number): { state: SpeakerState; recheckAt: number | null } {
  const { present, localId } = input;
  const history = prev.history.filter((id) => present.has(id));
  let state: SpeakerState = history.length === prev.history.length ? prev : { ...prev, history };

  // The shown person left: the most recent speaker still here, else a stand-in.
  if (state.shownId && !present.has(state.shownId)) {
    const back = history.find((id) => id !== state.shownId && id !== localId);
    state = back ? { ...state, shownId: back, shownAt: now, fallback: false } : { ...state, shownId: null, fallback: true };
  }

  const candidate = input.activeId && input.activeId !== localId && present.has(input.activeId) ? input.activeId : null;
  if (candidate && candidate !== state.shownId) {
    // The first real speaker replaces a stand-in at once.
    if (state.fallback || !state.shownId) return done(prev, show(state, candidate, now), null);
    const confirmed = state.confirmedId === candidate || (input.activeSpeaking && now - input.activeSince >= CONFIRM_MS);
    if (confirmed) {
      const holdEnds = state.shownAt + MIN_HOLD_MS;
      if (now >= holdEnds) return done(prev, show(state, candidate, now), null);
      return done(prev, state.confirmedId === candidate ? state : { ...state, confirmedId: candidate }, holdEnds);
    }
    const waiting = state.confirmedId ? { ...state, confirmedId: null } : state;
    return done(prev, waiting, input.activeSpeaking ? input.activeSince + CONFIRM_MS : null);
  }

  if (state.confirmedId && (candidate === state.shownId || !candidate)) state = { ...state, confirmedId: null };
  // The stand-in spoke: they're a real speaker now.
  if (candidate && state.fallback && candidate === state.shownId) state = show(state, candidate, state.shownAt);
  // Nobody has spoken yet: keep the best stand-in, which can change (someone turns their camera on).
  if (state.fallback) {
    const standIn = input.firstWithVideo ?? input.firstRemote;
    if (standIn !== state.shownId) state = { ...state, shownId: standIn, shownAt: now };
  }
  return done(prev, state, null);
}

function show(state: SpeakerState, id: string, now: number): SpeakerState {
  return { shownId: id, shownAt: now, fallback: false, history: [id, ...state.history.filter((x) => x !== id)].slice(0, HISTORY), confirmedId: null };
}

/** Returns the previous object when nothing changed, so a platform can skip a re-render. */
function done(prev: SpeakerState, state: SpeakerState, recheckAt: number | null) {
  const unchanged =
    state.shownId === prev.shownId &&
    state.shownAt === prev.shownAt &&
    state.fallback === prev.fallback &&
    state.confirmedId === prev.confirmedId &&
    state.history.length === prev.history.length &&
    state.history.every((id, i) => id === prev.history[i]);
  return { state: unchanged ? prev : state, recheckAt };
}
