import { describe, expect, test } from 'vitest';
import {
  cleanStoredExamples,
  cleanStoredExamplesOnce,
  deletePreset,
  deleteSession,
  mergeLibrary,
  onWriteError,
  openLibrary,
  readJson,
  savePreset,
  saveSession,
  seedDefaultPresets,
  STORAGE_KEYS,
  writeJson,
} from './storage.js';

function memoryStorage(initial = {}) {
  const items = new Map(Object.entries(initial));
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
  };
}

describe('storage domain', () => {
  test('returns fallback when storage has invalid json', () => {
    const storage = {
      getItem: () => '{broken',
      setItem: () => {},
    };

    expect(readJson(storage, 'sadhana', [])).toEqual([]);
  });

  test('writes json payloads', () => {
    const writes = new Map();
    const storage = {
      getItem: (key) => writes.get(key) ?? null,
      setItem: (key, value) => writes.set(key, value),
    };

    writeJson(storage, 'preset', { name: 'Mañana tranquila' });

    expect(JSON.parse(writes.get('preset'))).toEqual({ name: 'Mañana tranquila' });
  });

  test('deletes saved presets by id', () => {
    const storage = memoryStorage({
      'sadhana.presets': JSON.stringify([{ id: 'a' }, { id: 'b' }]),
    });

    const next = deletePreset(storage, 'a');

    expect(next).toEqual([{ id: 'b' }]);
  });

  test('deletes saved sessions by id', () => {
    const storage = memoryStorage({
      'sadhana.sessions': JSON.stringify([{ id: 'a' }, { id: 'b' }]),
    });

    const next = deleteSession(storage, 'b');

    expect(next).toEqual([{ id: 'a' }]);
  });

  test('saving user presets never evicts a seeded default', () => {
    const storage = memoryStorage();
    const defaults = Array.from({ length: 12 }, (_, i) => ({ id: `default-p${i}`, name: `Default ${i}` }));
    seedDefaultPresets(storage, defaults);

    for (let i = 0; i < 6; i += 1) savePreset(storage, { id: `user-${i}`, name: `Mio ${i}` });

    const stored = readJson(storage, STORAGE_KEYS.presets, []);
    defaults.forEach((preset) => {
      expect(stored.map((p) => p.id), `${preset.id} was evicted by a user save`).toContain(preset.id);
    });
  });

  test('keeps every preset and session: saving one never removes another', () => {
    const storage = memoryStorage();
    for (let i = 0; i < 40; i += 1) {
      savePreset(storage, { id: `p${i}` });
      saveSession(storage, { id: `s${i}` });
    }
    const presets = savePreset(storage, { id: 'p0', name: 'edited' });

    expect(presets).toHaveLength(40);
    expect(presets[0]).toEqual({ id: 'p0', name: 'edited' });
    expect(readJson(storage, STORAGE_KEYS.sessions, []).map((s) => s.id)).toEqual(Array.from({ length: 40 }, (_, i) => `s${39 - i}`));
  });

  test('a refused write is reported and does not throw', () => {
    const storage = { getItem: () => null, setItem: () => { throw new Error('full'); } };
    const seen = [];
    onWriteError((error) => seen.push(error.message));
    expect(writeJson(storage, 'x', 1)).toBe(false);
    onWriteError(() => {});
    expect(seen).toEqual(['full']);
  });

  const cue = { id: 'c', name: 'C', sound: 'bells/gong-deep.mp3', time: 0, duration: 30 };
  const preset = (id, name = id) => ({ id, name, durationSeconds: 120, cues: [cue] });

  test('openLibrary survives damaged storage and leaves it clean', () => {
    const storage = memoryStorage({
      'sadhana.presets': JSON.stringify([null, 3, { id: 'x' }, { id: 'y', cues: [null, { sound: 'nope.mp3' }] }, preset('good')]),
      'sadhana.sessions': JSON.stringify([null, { id: 's', durationSeconds: 'x' }]),
    });
    const { presets, sessions } = openLibrary(storage, [preset('default-a')]);

    expect(presets.map((p) => p.id)).toEqual(['good']);
    expect(sessions).toHaveLength(1);
    expect(readJson(storage, STORAGE_KEYS.presets, null)).toEqual(presets);

    const broken = memoryStorage({ 'sadhana.presets': '{"a":1}', 'sadhana.sessions': '7' });
    expect(openLibrary(broken, [preset('default-a')]).presets.map((p) => p.id)).toEqual(['default-a']);
  });

  test('mergeLibrary adds, replaces only the same id, and refuses what it cannot read', () => {
    const storage = memoryStorage({ 'sadhana.presets': JSON.stringify([preset('a', 'mine'), preset('b')]) });
    for (const bad of ['', '{', 'null', '[]', '{"presets":[null]}', '{"presets":"x"}']) expect(mergeLibrary(storage, bad)).toBeNull();
    expect(readJson(storage, STORAGE_KEYS.presets, [])).toHaveLength(2);

    const result = mergeLibrary(storage, JSON.stringify({
      presets: [preset('a', 'theirs'), preset('c')],
      sessions: [{ id: 'old', createdAt: '2026-01-01T00:00:00Z' }, { id: 'new', createdAt: '2026-02-01T00:00:00Z' }],
    }));
    expect(result.presets.map((p) => p.name)).toEqual(['theirs', 'c', 'b']);
    expect(result.sessions.map((s) => s.id)).toEqual(['new', 'old']);
    expect([result.addedPresets, result.addedSessions]).toEqual([2, 2]);
  });

  test('cleanStoredExamples preserves presets with default cue names', () => {
    const storage = memoryStorage({
      'sadhana.presets': JSON.stringify([
        { id: 'user-preset', name: 'Nueva cue' },
        { id: 'user-preset-2', name: 'Nueva cue copia' },
      ]),
      'sadhana.sessions': JSON.stringify([]),
    });

    const result = cleanStoredExamples(storage);

    expect(result.presets).toHaveLength(2);
  });

  test('cleans old sample presets and sessions from storage', () => {
    const storage = memoryStorage({
      'sadhana.presets': JSON.stringify([
        { id: 'sample-ritual', name: 'Ritual base' },
        { id: 'manual', name: 'Trabajo real' },
        { id: 'old', name: 'Bosque prueba browser' },
      ]),
      'sadhana.sessions': JSON.stringify([
        { id: 'morning', name: 'Mañana tranquila' },
        { id: 'real-session', name: 'Sesion guardada' },
      ]),
    });

    const result = cleanStoredExamples(storage);

    expect(result.presets).toEqual([{ id: 'manual', name: 'Trabajo real' }]);
    expect(result.sessions).toEqual([{ id: 'real-session', name: 'Sesion guardada' }]);
  });

  test('cleanStoredExamplesOnce filters on first run and sets the cleaned flag', () => {
    const storage = memoryStorage({
      'sadhana.presets': JSON.stringify([
        { id: 'sample-ritual', name: 'Ritual base' },
        { id: 'manual', name: 'Trabajo real' },
      ]),
      'sadhana.sessions': JSON.stringify([]),
    });

    const result = cleanStoredExamplesOnce(storage);

    expect(result.presets).toEqual([{ id: 'manual', name: 'Trabajo real' }]);
    expect(readJson(storage, STORAGE_KEYS.examplesCleaned, false)).toBe(true);
  });

  test('cleanStoredExamplesOnce does not filter again once the flag is set', () => {
    const storage = memoryStorage({
      'sadhana.examplesCleaned': JSON.stringify(true),
      'sadhana.presets': JSON.stringify([
        { id: 'whatever', name: 'Relajación profunda' },
      ]),
      'sadhana.sessions': JSON.stringify([]),
    });

    const result = cleanStoredExamplesOnce(storage);

    expect(result.presets).toEqual([{ id: 'whatever', name: 'Relajación profunda' }]);
  });

  test('seedDefaultPresets writes defaults when storage is empty', () => {
    const storage = memoryStorage();
    const defaults = [{ id: 'p1', name: 'Preset 1', cues: [] }];

    const result = seedDefaultPresets(storage, defaults);

    expect(result).toEqual(defaults);
    expect(readJson(storage, STORAGE_KEYS.presets, [])).toEqual(defaults);
  });

  test('seedDefaultPresets does not overwrite existing presets', () => {
    const existing = [{ id: 'user', name: 'Mi preset', cues: [] }];
    const storage = memoryStorage({
      'sadhana.presets': JSON.stringify(existing),
    });

    const result = seedDefaultPresets(storage, [{ id: 'default', name: 'Default', cues: [] }]);

    expect(result).toEqual(existing);
  });

  test('showSoundNames key exists and round-trips correctly', () => {
    const storage = memoryStorage();
    writeJson(storage, STORAGE_KEYS.showSoundNames, false);
    expect(readJson(storage, STORAGE_KEYS.showSoundNames, true)).toBe(false);
    expect(readJson(memoryStorage(), STORAGE_KEYS.showSoundNames, true)).toBe(true);
  });
});
