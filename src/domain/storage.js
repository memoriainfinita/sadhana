import { normalizeList, normalizePreset, normalizeSession } from './normalize.js';

export const STORAGE_KEYS = {
  presets: 'sadhana.presets',
  sessions: 'sadhana.sessions',
  showSoundNames: 'sadhana.showSoundNames',
  examplesCleaned: 'sadhana.examplesCleaned',
  lang: 'sadhana.lang',
  settings: 'sadhana.settings',
  draft: 'sadhana.draft',
};

const OLD_SAMPLE_IDS = new Set([
  'sample-ritual',
  'sample-breath',
  'morning',
  'deep',
  'walk',
  'breath',
]);

const OLD_SAMPLE_NAMES = new Set([
  'Ritual base',
  'Respiracion corta',
  'Bosque suave',
  'Bosque prueba browser',
  'Mañana tranquila',
  'Relajación profunda',
  'Paseo consciente',
  'Respiración',
]);

export function readJson(storage, key, fallback) {
  try {
    const raw = storage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

let reportWriteError = () => {};
export function onWriteError(handler) {
  reportWriteError = handler;
}

// False when the browser refuses: no room left, or storage turned off.
export function writeJson(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    reportWriteError(error);
    return false;
  }
}

export function savePreset(storage, preset) {
  const presets = readJson(storage, STORAGE_KEYS.presets, []);
  const next = [preset, ...presets.filter((item) => item.id !== preset.id)];
  writeJson(storage, STORAGE_KEYS.presets, next);
  return next;
}

export function saveSession(storage, session) {
  const sessions = readJson(storage, STORAGE_KEYS.sessions, []);
  const next = [session, ...sessions];
  writeJson(storage, STORAGE_KEYS.sessions, next);
  return next;
}

export function deletePreset(storage, presetId) {
  const next = readJson(storage, STORAGE_KEYS.presets, []).filter((preset) => preset.id !== presetId);
  writeJson(storage, STORAGE_KEYS.presets, next);
  return next;
}

export function deleteSession(storage, sessionId) {
  const next = readJson(storage, STORAGE_KEYS.sessions, []).filter((session) => session.id !== sessionId);
  writeJson(storage, STORAGE_KEYS.sessions, next);
  return next;
}

export function seedDefaultPresets(storage, defaults) {
  const existing = readJson(storage, STORAGE_KEYS.presets, []);
  if (existing.length > 0) return existing;
  writeJson(storage, STORAGE_KEYS.presets, defaults);
  return defaults;
}

function isOldSample(item) {
  return OLD_SAMPLE_IDS.has(item?.id) || OLD_SAMPLE_NAMES.has(item?.name);
}

export function cleanStoredExamples(storage) {
  const list = (key) => { const value = readJson(storage, key, []); return Array.isArray(value) ? value : []; };
  const presets = list(STORAGE_KEYS.presets).filter((preset) => !isOldSample(preset));
  const sessions = list(STORAGE_KEYS.sessions).filter((session) => !isOldSample(session));

  writeJson(storage, STORAGE_KEYS.presets, presets);
  writeJson(storage, STORAGE_KEYS.sessions, sessions);

  return { presets, sessions };
}

// One-time migration: purge legacy sample presets/sessions from existing users
// once, then never filter by name again (avoids deleting user data that happens
// to share a name with an old sample).
export function cleanStoredExamplesOnce(storage) {
  if (readJson(storage, STORAGE_KEYS.examplesCleaned, false)) {
    return {
      presets: readJson(storage, STORAGE_KEYS.presets, []),
      sessions: readJson(storage, STORAGE_KEYS.sessions, []),
    };
  }

  const result = cleanStoredExamples(storage);
  writeJson(storage, STORAGE_KEYS.examplesCleaned, true);
  return result;
}

// What the app starts with. The clean version is written back, so that every later read is safe.
export function openLibrary(storage, defaults) {
  const stored = cleanStoredExamplesOnce(storage);
  const presets = normalizeList(stored.presets, normalizePreset);
  const sessions = normalizeList(stored.sessions, normalizeSession);
  writeJson(storage, STORAGE_KEYS.presets, presets);
  writeJson(storage, STORAGE_KEYS.sessions, sessions);
  return { presets: seedDefaultPresets(storage, defaults), sessions };
}

// Adds exported data to what there is. Null, and nothing touched, when it holds nothing usable.
export function mergeLibrary(storage, raw) {
  let data = null;
  try { data = JSON.parse(raw); } catch { return null; }
  const presets = normalizeList(data?.presets, normalizePreset);
  const sessions = normalizeList(data?.sessions, normalizeSession);
  if (!presets.length && !sessions.length) return null;
  const merge = (key, incoming) => {
    const ids = new Set(incoming.map((item) => item.id));
    const next = [...incoming, ...readJson(storage, key, []).filter((item) => !ids.has(item.id))];
    if (key === STORAGE_KEYS.sessions) next.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
    writeJson(storage, key, next);
    return next;
  };
  return {
    presets: merge(STORAGE_KEYS.presets, presets),
    sessions: merge(STORAGE_KEYS.sessions, sessions),
    addedPresets: presets.length,
    addedSessions: sessions.length,
  };
}
