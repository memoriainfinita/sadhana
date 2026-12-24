import { describe, expect, test } from 'vitest';
import {
  createSessionState,
  elapsedAt,
  getRemainingSeconds,
  sessionReducer,
  sessionDisplay,
} from './session.js';

describe('sessionDisplay', () => {
  const t = (key, vars) => (key === 'sessions.withCue' ? `Sesion con ${vars.name}`
    : key === 'sessions.defaultName' ? 'Sesion completada' : key);
  const fmtDuration = (s) => `${Math.round(s / 60)} min`;
  const fmtDate = () => 'hace 1 hora';

  test('formats a new raw session', () => {
    const item = { cueName: 'Bosque', durationSeconds: 1200, createdAt: '2026-06-14T10:00:00Z' };
    expect(sessionDisplay(item, t, fmtDuration, fmtDate)).toEqual({
      name: 'Sesion con Bosque', duration: '20 min', when: 'hace 1 hora',
    });
  });

  test('falls back to old preformatted fields for legacy sessions', () => {
    const item = { name: 'Sesion vieja', duration: '15 min', when: 'Hoy, 09:00' };
    expect(sessionDisplay(item, t, fmtDuration, fmtDate)).toEqual({
      name: 'Sesion vieja', duration: '15 min', when: 'Hoy, 09:00',
    });
  });

  test('uses default name when neither cueName nor legacy name present', () => {
    expect(sessionDisplay({ durationSeconds: 600 }, t, fmtDuration, fmtDate).name)
      .toBe('Sesion completada');
  });
});

describe('session domain', () => {
  test('starts a session from idle state', () => {
    const state = createSessionState({ durationSeconds: 1440 });
    const next = sessionReducer(state, { type: 'start', now: 1000 });

    expect(next.status).toBe('running');
    expect(next.startedAt).toBe(1000);
    expect(next.elapsedSeconds).toBe(0);
  });

  test('pauses and resumes without counting paused time', () => {
    let state = createSessionState({ durationSeconds: 120 });
    state = sessionReducer(state, { type: 'start', now: 0 });
    state = sessionReducer(state, { type: 'tick', now: 30_000 });
    state = sessionReducer(state, { type: 'pause', now: 30_000 });
    state = sessionReducer(state, { type: 'resume', now: 90_000 });
    state = sessionReducer(state, { type: 'tick', now: 100_000 });

    expect(state.elapsedSeconds).toBe(40);
    expect(getRemainingSeconds(state)).toBe(80);
  });

  test('stop returns the session to idle timing', () => {
    let state = createSessionState({ durationSeconds: 120 });
    state = sessionReducer(state, { type: 'start', now: 0 });
    state = sessionReducer(state, { type: 'tick', now: 50_000 });
    state = sessionReducer(state, { type: 'stop' });

    expect(state.status).toBe('idle');
    expect(state.elapsedSeconds).toBe(0);
  });

  test('nudges elapsed time within session bounds', () => {
    let state = createSessionState({ durationSeconds: 120 });
    state = sessionReducer(state, { type: 'start', now: 0 });
    state = sessionReducer(state, { type: 'tick', now: 30_000 });

    expect(sessionReducer(state, { type: 'nudge', seconds: 15 }).elapsedSeconds).toBe(45);
    expect(sessionReducer(state, { type: 'nudge', seconds: -60 }).elapsedSeconds).toBe(0);
    expect(sessionReducer(state, { type: 'nudge', seconds: 200 }).elapsedSeconds).toBe(120);
  });

  const run = (...actions) => actions.reduce(sessionReducer, createSessionState({ durationSeconds: 120 }));

  test('moving while paused holds when the session resumes', () => {
    const state = run({ type: 'start', now: 0 }, { type: 'tick', now: 30_000 }, { type: 'pause', now: 30_000 },
      { type: 'nudge', seconds: 60, now: 40_000 }, { type: 'resume', now: 50_000 }, { type: 'tick', now: 51_000 });
    expect(state.elapsedSeconds).toBe(91);
  });

  test('moving while running counts from there, also after a pause', () => {
    const state = run({ type: 'start', now: 0 }, { type: 'pause', now: 10_000 }, { type: 'resume', now: 20_000 },
      { type: 'tick', now: 25_000 }, { type: 'nudge', seconds: 15, now: 25_000 }, { type: 'tick', now: 27_000 });
    expect(state.elapsedSeconds).toBe(32);
  });

  test('starts from the playhead, and from zero once finished', () => {
    const placed = run({ type: 'nudge', seconds: 50, now: 0 }, { type: 'start', now: 1000 }, { type: 'tick', now: 3000 });
    expect(placed.elapsedSeconds).toBe(52);
    const again = run({ type: 'start', now: 0 }, { type: 'tick', now: 200_000 }, { type: 'start', now: 300_000 });
    expect([again.status, again.elapsedSeconds]).toEqual(['running', 0]);
  });

  test('changing the length does not move a running session', () => {
    const state = run({ type: 'start', now: 0 }, { type: 'tick', now: 50_000 }, { type: 'setDuration', durationSeconds: 300 });
    expect([state.elapsedSeconds, state.durationSeconds, state.status]).toEqual([50, 300, 'running']);
  });

  test('elapsedAt has decimals, stops while paused and never passes the end', () => {
    const running = run({ type: 'start', now: 1000 });
    expect(elapsedAt(running, 3250)).toBe(2.25);
    expect(elapsedAt(sessionReducer(running, { type: 'pause', now: 3000 }), 90_000)).toBe(2);
    expect(elapsedAt(running, 999_000)).toBe(120);
  });
});
