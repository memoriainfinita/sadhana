// Data from storage, or pasted by the user, turned into something the app can draw and play.
// What cannot be understood is dropped; null means there is nothing usable.
import { SOUND_OPTIONS } from './sounds.js';
import { MAX_DURATION_SECONDS, MIN_DURATION_SECONDS } from './session.js';

const KINDS = new Set(['bell', 'ambient', 'fx', 'gong', 'bowl']);
const SOUNDS = new Set(SOUND_OPTIONS.map((option) => option.value));
const isHex = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const text = (value, fallback = '') => (typeof value === 'string' ? value : fallback);
const number = (value, fallback, min, max) =>
  (typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback);
const newId = () => globalThis.crypto.randomUUID();

export function normalizeDuration(value, fallback) {
  return Math.round(number(value, fallback, MIN_DURATION_SECONDS, MAX_DURATION_SECONDS));
}

export function normalizeCue(cue, durationSeconds) {
  if (!cue || typeof cue !== 'object' || !SOUNDS.has(cue.sound)) return null;
  const duration = number(cue.duration, 30, 1, MAX_DURATION_SECONDS);
  const fadeOut = number(cue.fadeOut, 0, 0, duration);
  const kind = KINDS.has(cue.kind) ? cue.kind : 'bell';
  return {
    id: text(cue.id) || `cue-${newId()}`,
    name: text(cue.name, 'Cue'),
    kind,
    icon: text(cue.icon, kind),
    color: isHex(cue.color) ? cue.color : '#f6a133',
    sound: cue.sound,
    time: number(cue.time, 0, 0, durationSeconds),
    duration,
    volume: number(cue.volume, 70, 0, 100),
    fadeIn: number(cue.fadeIn, 0, 0, duration - fadeOut),
    fadeOut,
    instruction: text(cue.instruction),
    instructionDuration: number(cue.instructionDuration, 5, 1, 600),
    notes: text(cue.notes),
    ...(typeof cue.loop === 'boolean' && { loop: cue.loop }),
  };
}

export function normalizeCues(cues, durationSeconds) {
  if (!Array.isArray(cues)) return [];
  const seen = new Set();
  return cues.map((cue) => normalizeCue(cue, durationSeconds)).filter((cue) => {
    if (!cue || seen.has(cue.id)) return false;
    seen.add(cue.id);
    return true;
  });
}

export function normalizePreset(preset) {
  if (!preset || typeof preset !== 'object' || !Array.isArray(preset.cues)) return null;
  // Presets saved before the field existed get the end of their last cue, in whole minutes.
  const lastEnd = preset.cues.reduce((max, cue) => Math.max(max, (cue?.time ?? 0) + (cue?.duration ?? 0) || 0), 0);
  const durationSeconds = normalizeDuration(preset.durationSeconds, normalizeDuration(Math.ceil(lastEnd / 60) * 60, 60));
  const cues = normalizeCues(preset.cues, durationSeconds);
  if (!cues.length) return null;
  return {
    id: text(preset.id) || newId(),
    name: text(preset.name).trim() || 'Preset Sadhana',
    createdAt: text(preset.createdAt),
    durationSeconds,
    cues,
  };
}

export function normalizeSession(item) {
  if (!item || typeof item !== 'object') return null;
  const created = text(item.createdAt);
  return {
    id: text(item.id) || newId(),
    color: isHex(item.color) ? item.color : '#f6a133',
    cueName: text(item.cueName, null),
    durationSeconds: number(item.durationSeconds, null, 0, MAX_DURATION_SECONDS),
    createdAt: Number.isNaN(Date.parse(created)) ? null : created,
    // Written by the first versions, already formatted.
    ...(['name', 'duration', 'when'].reduce((old, key) => (typeof item[key] === 'string' ? { ...old, [key]: item[key] } : old), {})),
  };
}

export function normalizeList(list, normalize) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list.map(normalize).filter((item) => {
    if (!item || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export function normalizeSettings(value) {
  const s = value && typeof value === 'object' ? value : {};
  return {
    theme: s.theme === 'contrast' ? 'contrast' : 'dim',
    accentColor: isHex(s.accentColor) ? s.accentColor : '#f6a133',
    masterVolume: number(s.masterVolume, 80, 0, 100),
    muted: s.muted === true,
  };
}
