import { describe, expect, test } from 'vitest';
import { CuePlayer } from './player.js';

const LENGTH = { 'ambient/rain.mp3': 100, 'bells/gong.mp3': 20 };

function setup({ ready = true } = {}) {
  const made = [];
  const errors = [];
  const player = new CuePlayer({
    basePath: '',
    onError: (...args) => errors.push(args),
    createAudio: () => {
      const handlers = {};
      const audio = {
        paused: true, ended: false, currentTime: 0, volume: 1, plays: 0,
        addEventListener: (name, fn) => { handlers[name] = fn; },
        fire: (name) => handlers[name]?.(),
        play() { this.paused = false; this.plays += 1; return Promise.resolve(); },
        pause() { this.paused = true; },
        set src(value) { this.url = value; this.duration = LENGTH[value]; if (ready) handlers.loadedmetadata?.(); },
        get src() { return this.url; },
      };
      made.push(audio);
      return audio;
    },
  });
  const sounding = () => made.filter((a) => !a.paused).map((a) => [a.src, +a.currentTime.toFixed(1), +a.volume.toFixed(2)]);
  return { player, made, errors, sounding };
}
const rain = { id: 'rain', sound: 'ambient/rain.mp3', time: 10, duration: 500, volume: 50, fadeIn: 10, fadeOut: 0 };
const gong = { id: 'gong', sound: 'bells/gong.mp3', time: 5, duration: 60, volume: 100, fadeIn: 0, fadeOut: 0 };

describe('CuePlayer', () => {
  test('starts, fades and stops what the session asks for', () => {
    const { player, sounding } = setup();
    player.update([rain, gong], 4);
    expect(sounding()).toEqual([]);
    player.update([rain, gong], 5);
    expect(sounding()).toEqual([['bells/gong.mp3', 0, 1]]);
    for (let s = 6; s <= 15; s += 1) player.update([rain, gong], s);
    expect(sounding()).toEqual([['bells/gong.mp3', 0, 1], ['ambient/rain.mp3', 0, 0.25]]);
    for (let s = 16; s <= 26; s += 1) player.update([rain, gong], s);
    expect(sounding()).toEqual([['ambient/rain.mp3', 0, 0.5]]);   // the gong file is over
  });

  test('a bed longer than its file goes on with a second pass', () => {
    const { player, made, sounding } = setup();
    for (let s = 10; s <= 107; s += 1) player.update([rain], s);
    expect(sounding()).toHaveLength(2);
    for (let s = 108; s <= 509; s += 1) {
      player.update([rain], s);
      expect(sounding().length).toBeGreaterThan(0);
    }
    expect(made).toHaveLength(6);
    player.update([rain], 510);
    expect(sounding()).toEqual([]);
  });

  test('jumping only plays what sounds there, at its place', () => {
    const { player, made, sounding } = setup();
    player.update([rain, gong], 5);
    player.update([rain, gong], 119.9);   // reads the length of the file
    player.update([rain, gong], 120);
    expect(sounding()).toEqual([['ambient/rain.mp3', 14, 0.5]]);
    player.update([rain, gong], 7);
    expect(sounding()).toEqual([['bells/gong.mp3', 2, 1]]);
    expect(made.filter((a) => a.plays > 0)).toHaveLength(3);
  });

  test('deep into a loop it waits to know the length of the file', () => {
    const { player, made, sounding } = setup({ ready: false });
    player.update([rain], 120);
    player.update([rain], 120.1);
    expect(sounding()).toEqual([]);
    expect(made).toHaveLength(1);
    made[0].fire('loadedmetadata');
    player.update([rain], 120.2);
    expect(sounding()).toEqual([['ambient/rain.mp3', 14.2, 0.5]]);
  });

  test('pause holds the sound and update resumes it without starting over', () => {
    const { player, made, sounding } = setup();
    player.update([gong], 5);
    made[0].currentTime = 3;
    player.pause();
    expect(sounding()).toEqual([]);
    player.update([gong], 8 - 2);
    expect(sounding()).toEqual([['bells/gong.mp3', 3, 1]]);
    expect(made).toHaveLength(1);
  });

  test('muted sounds go on in silence and come back', () => {
    const { player, sounding } = setup();
    player.setOutput(0.5, true);
    player.update([gong], 5);
    expect(sounding()).toEqual([['bells/gong.mp3', 0, 0]]);
    player.setOutput(0.5, false);
    player.update([gong], 6);
    expect(sounding()).toEqual([['bells/gong.mp3', 0, 0.5]]);
  });

  test('hush silences what sounds now, not what comes later', () => {
    const { player, sounding } = setup();
    player.update([gong, rain], 9);
    player.hush();
    player.update([gong, rain], 9.5);
    expect(sounding()).toEqual([]);
    player.update([gong, rain], 10.5);
    expect(sounding().map(([src]) => src)).toEqual(['ambient/rain.mp3']);
  });

  test('the preview is apart from the session', () => {
    const { player, sounding } = setup();
    player.update([rain], 10);
    player.startPreview(gong, 0);
    expect(sounding()).toHaveLength(2);
    player.stop();
    expect(sounding().map(([src]) => src)).toEqual(['bells/gong.mp3']);
    player.updatePreview(61_000);
    expect(sounding()).toEqual([]);
    expect(player.previewing).toBeNull();
  });

  test('a file that does not load is reported once', () => {
    const { player, made, errors } = setup({ ready: false });
    player.update([gong], 5);
    made[0].fire('error');
    player.stop();
    player.update([gong], 5);
    made[1].fire('error');
    expect(errors).toEqual([['missing', 'bells/gong.mp3']]);
  });
});
