import { describe, expect, test } from 'vitest';
import { cueInstruction, cueName, localizeCue, presetName } from './content.js';

const texts = {
  'presets.default-yoga-nidra': 'Yoga Nidra EN',
  'presets.default-relajacion-profunda': 'Deep relaxation',
  'cueInstructions.yn-start': 'Lie down',
  'cueNames.Inicio': 'Start',
};
const t = (key) => texts[key] ?? key;

describe('texts that come with the app', () => {
  test('are translated while they are untouched, also in copies saved without accents', () => {
    expect(presetName({ id: 'default-yoga-nidra', name: 'Yoga Nidra' }, t)).toBe('Yoga Nidra EN');
    expect(presetName({ id: 'default-relajacion-profunda', name: 'Relajacion profunda' }, t)).toBe('Deep relaxation');
    expect(cueInstruction({ id: 'yn-start', instruction: 'Acuestate. Ojos cerrados. No te muevas' }, t)).toBe('Lie down');
    expect(cueName({ id: 'yn-start', name: 'Inicio' }, t)).toBe('Start');
  });

  test('are shown as written once the user changes them', () => {
    expect(presetName({ id: 'default-yoga-nidra', name: 'Mi nidra' }, t)).toBe('Mi nidra');
    expect(cueInstruction({ id: 'yn-start', instruction: 'Siéntate' }, t)).toBe('Siéntate');
    expect(cueName({ id: 'yn-start', name: 'Uno' }, t)).toBe('Uno');
    expect(cueInstruction({ id: 'yn-start', instruction: '' }, t)).toBe('');
  });

  test('user content and missing content', () => {
    expect(presetName({ id: 'abc', name: 'Mi preset' }, t)).toBe('Mi preset');
    expect(cueName({ id: 'cue-1', name: 'Inicio' }, t)).toBe('Inicio');
    expect([presetName(null, t), cueInstruction(null, t)]).toEqual(['', '']);
  });

  test('a copy takes the texts in the language on screen', () => {
    expect(localizeCue({ id: 'yn-start', name: 'Inicio', instruction: 'x', notes: '' }, t)).toMatchObject({ name: 'Start', instruction: 'x' });
  });
});
