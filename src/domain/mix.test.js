import { describe, expect, test } from 'vitest';
import { activeCues, cueLoops, envelope, passes } from './mix.js';

describe('mix', () => {
  test('ambient beds repeat unless the cue says otherwise', () => {
    expect(cueLoops({ sound: 'ambient/rain.mp3' })).toBe(true);
    expect(cueLoops({ sound: 'bells/gong.mp3' })).toBe(false);
    expect(cueLoops({ sound: 'ambient/rain.mp3', loop: false })).toBe(false);
    expect(cueLoops({ sound: 'fx/clock.mp3', loop: true })).toBe(true);
  });

  test('a cue sounds from its start up to, not including, its end', () => {
    const cues = [{ id: 'a', time: 10, duration: 5 }];
    expect([9.9, 10, 14.9, 15].map((s) => activeCues(cues, s).length)).toEqual([0, 1, 1, 0]);
  });

  test('envelope rises, holds and falls', () => {
    const cue = { duration: 20, fadeIn: 4, fadeOut: 10 };
    expect([0, 2, 4, 10, 15, 20, 25].map((s) => envelope(cue, s))).toEqual([0, 0.5, 1, 1, 0.5, 0, 0]);
    expect(envelope({ duration: 5, fadeIn: 0, fadeOut: 0 }, 0)).toBe(1);
  });

  test('a sound that does not repeat ends with its file', () => {
    expect(passes(5, 30, false)).toEqual([{ pass: 0, position: 5, gain: 1 }]);
    expect(passes(30, 30, false)).toEqual([]);
  });

  test('a repeated sound is never silent and never runs past its file, for as long as it is asked', () => {
    for (const length of [2, 30, 147.3]) {
      for (let offset = 0; offset < 2850; offset += 0.37) {
        const now = passes(offset, length, true);
        const power = now.reduce((sum, p) => sum + p.gain ** 2, 0);
        expect(power).toBeCloseTo(1);
        now.forEach((p) => {
          expect(p.position).toBeGreaterThanOrEqual(0);
          expect(p.position).toBeLessThanOrEqual(length + 1e-9);
        });
      }
    }
  });

  test('each pass moves forward without jumps, so it can be one audio element', () => {
    const last = new Map();
    for (let offset = 0; offset < 300; offset += 0.05) {
      passes(offset, 60, true).forEach(({ pass, position }) => {
        if (last.has(pass)) expect(position - last.get(pass)).toBeCloseTo(0.05);
        last.set(pass, position);
      });
    }
    expect([...last.keys()]).toEqual([0, 1, 2, 3, 4, 5]);
  });
});
