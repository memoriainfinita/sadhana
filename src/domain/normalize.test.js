import { describe, expect, test } from 'vitest';
import { DEFAULT_CUES } from './cues.js';
import { DEFAULT_PRESETS } from './presets.js';
import { normalizeCue, normalizeCues, normalizePreset, normalizeSession, normalizeSettings } from './normalize.js';

describe('normalize', () => {
  test('leaves what comes with the app exactly as it is', () => {
    DEFAULT_PRESETS.forEach((preset) => expect(normalizePreset(preset)).toEqual(preset));
    expect(normalizeCues(DEFAULT_CUES, 1440)).toEqual(DEFAULT_CUES);
  });

  test('drops what cannot be played', () => {
    expect([null, 3, {}, { sound: '../secret.mp3' }].map((c) => normalizeCue(c, 60))).toEqual([null, null, null, null]);
    expect([null, {}, { cues: 'x' }, { cues: [] }, { cues: [null] }].map(normalizePreset)).toEqual([null, null, null, null, null]);
  });

  test('repairs numbers, colours and texts out of range', () => {
    const cue = normalizeCue({ sound: 'bells/gong-deep.mp3', time: 1e9, duration: -5, volume: 900, fadeIn: 50, fadeOut: 80, color: 'red;}', name: 7, loop: 'yes' }, 60);
    expect(cue).toMatchObject({ time: 60, duration: 1, volume: 100, fadeIn: 0, fadeOut: 1, color: '#f6a133', name: 'Cue' });
    expect('loop' in cue).toBe(false);
    expect(cue.id).toMatch(/^cue-/);
  });

  test('a preset without length gets the end of its last cue, in whole minutes', () => {
    const sound = 'bells/gong-deep.mp3';
    expect(normalizePreset({ cues: [{ sound, time: 1770, duration: 120 }, { sound, id: 'b' }] }).durationSeconds).toBe(1920);
    expect(normalizePreset({ cues: [{ sound }] }).durationSeconds).toBe(60);
  });

  test('sessions of the first versions keep their written texts', () => {
    expect(normalizeSession({ id: 'a', name: 'Vieja', duration: '15 min', when: 'Hoy', createdAt: 'nope' }))
      .toMatchObject({ name: 'Vieja', duration: '15 min', when: 'Hoy', createdAt: null, durationSeconds: null });
  });

  test('settings', () => {
    expect(normalizeSettings(null)).toEqual({ theme: 'dim', accentColor: '#f6a133', masterVolume: 80, muted: false });
    expect(normalizeSettings({ theme: 'contrast', accentColor: '#112233', masterVolume: 0, muted: true }))
      .toEqual({ theme: 'contrast', accentColor: '#112233', masterVolume: 0, muted: true });
  });
});
