// The texts that come with the app are stored in Spanish inside presets and cues, and shown in the
// active language. A text the user has changed is theirs and is shown as written, whatever its id.
import { DEFAULT_CUES } from './cues.js';
import { DEFAULT_PRESETS } from './presets.js';

const presetsById = new Map(DEFAULT_PRESETS.map((preset) => [preset.id, preset]));
const cuesById = new Map([...DEFAULT_CUES, ...DEFAULT_PRESETS.flatMap((preset) => preset.cues)].map((cue) => [cue.id, cue]));

// Copies saved by earlier versions had no accents.
const plain = (text) => (text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

function resolve(own, original, key, t) {
  if (!own) return '';
  if (original === undefined || plain(own) !== plain(original)) return own;
  const translated = t(key);
  return translated === key ? original : translated;
}

export const presetName = (preset, t) =>
  resolve(preset?.name, presetsById.get(preset?.id)?.name, `presets.${preset?.id}`, t);

export const cueName = (cue, t) => {
  const original = cuesById.get(cue?.id)?.name;
  return resolve(cue?.name, original, `cueNames.${original}`, t);
};

export const cueInstruction = (cue, t) =>
  resolve(cue?.instruction, cuesById.get(cue?.id)?.instruction, `cueInstructions.${cue?.id}`, t);

export const cueNotes = (cue, t) =>
  resolve(cue?.notes, cuesById.get(cue?.id)?.notes, `cueNotes.${cue?.id}`, t);

// A copy has a new id, so it carries the texts already resolved.
export const localizeCue = (cue, t) => ({
  ...cue, name: cueName(cue, t), instruction: cueInstruction(cue, t), notes: cueNotes(cue, t),
});
