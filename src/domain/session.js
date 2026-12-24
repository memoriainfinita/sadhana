export const MIN_DURATION_SECONDS = 60;
export const MAX_DURATION_SECONDS = 24 * 60 * 60;

export function createSessionState({ durationSeconds = 24 * 60 } = {}) {
  return {
    status: 'idle',
    durationSeconds,
    startedAt: null,
    pausedAt: null,
    accumulatedPauseMs: 0,
    elapsedSeconds: 0,
  };
}

// Seconds into the session at this instant, with decimals: the state only keeps whole ones.
export function elapsedAt(state, now) {
  if (state.startedAt === null) return state.elapsedSeconds;
  const until = state.status === 'paused' ? state.pausedAt : now;
  return Math.min(state.durationSeconds, Math.max(0, (until - state.startedAt - state.accumulatedPauseMs) / 1000));
}

export function getRemainingSeconds(state) {
  return Math.max(0, state.durationSeconds - state.elapsedSeconds);
}

// Derives display strings for a session card, formatting raw fields with the
// supplied helpers and falling back to legacy preformatted fields for sessions
// saved before the raw model. fmtDuration(seconds) and fmtDate(isoString) are
// passed in so this stays pure (locale lives in the caller).
export function sessionDisplay(item, t, fmtDuration, fmtDate) {
  const name = item.cueName ? t('sessions.withCue', { name: item.cueName })
    : item.name ?? t('sessions.defaultName');
  const duration = item.durationSeconds != null ? fmtDuration(item.durationSeconds)
    : item.duration ?? '';
  const when = item.createdAt ? fmtDate(item.createdAt)
    : item.when ?? '';
  return { name, duration, when };
}

export function sessionReducer(state, action) {
  switch (action.type) {
    case 'setDuration': {
      const durationSeconds = Math.min(MAX_DURATION_SECONDS,
        Math.max(MIN_DURATION_SECONDS, Number(action.durationSeconds) || state.durationSeconds));
      if (state.status === 'complete') return createSessionState({ durationSeconds });
      return { ...state, durationSeconds, elapsedSeconds: Math.min(state.elapsedSeconds, durationSeconds) };
    }
    case 'start': {
      if (state.status === 'running') return state;
      // From the playhead, unless it is at the end.
      const from = state.status === 'idle' && state.elapsedSeconds < state.durationSeconds ? state.elapsedSeconds : 0;
      return {
        ...state,
        status: 'running',
        startedAt: action.now - from * 1000,
        pausedAt: null,
        accumulatedPauseMs: 0,
        elapsedSeconds: from,
      };
    }
    case 'pause': {
      if (state.status !== 'running') return state;
      return {
        ...state,
        status: 'paused',
        pausedAt: action.now,
      };
    }
    case 'resume': {
      if (state.status !== 'paused') return state;
      return {
        ...state,
        status: 'running',
        accumulatedPauseMs: state.accumulatedPauseMs + (action.now - state.pausedAt),
        pausedAt: null,
      };
    }
    case 'tick': {
      if (state.status !== 'running' || state.startedAt === null) return state;
      const elapsedSeconds = Math.min(
        state.durationSeconds,
        Math.floor((action.now - state.startedAt - state.accumulatedPauseMs) / 1000)
      );
      return {
        ...state,
        status: elapsedSeconds >= state.durationSeconds ? 'complete' : 'running',
        elapsedSeconds,
      };
    }
    case 'nudge': {
      const elapsedSeconds = Math.max(
        0,
        Math.min(state.durationSeconds, state.elapsedSeconds + action.seconds)
      );
      // Going back from the end leaves the session ready to start there.
      if (state.status === 'complete') {
        return { ...createSessionState({ durationSeconds: state.durationSeconds }), elapsedSeconds };
      }
      if (state.status === 'idle') return { ...state, elapsedSeconds };
      const reference = state.status === 'paused' ? state.pausedAt : action.now;
      return {
        ...state,
        elapsedSeconds,
        startedAt: reference - elapsedSeconds * 1000 - state.accumulatedPauseMs,
      };
    }
    case 'stop':
      return createSessionState({ durationSeconds: state.durationSeconds });
    default:
      return state;
  }
}
