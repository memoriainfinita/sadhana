import { activeCues, cueLoops, envelope, passes } from './mix.js';

const PREVIEW = 'preview';
// Further apart than this, the session has jumped (a seek, or the computer woke up) and every
// sound is placed again. Below it the audio keeps its own clock: correcting it would be heard.
const JUMP_SECONDS = 1.5;

// Makes the speakers match the session. Nothing here is scheduled ahead: update() is called several
// times a second with the current instant and starts, stops or changes the volume of what differs.
export class CuePlayer {
  constructor({ basePath = `${import.meta.env.BASE_URL}audio/`, createAudio = () => new Audio(), onError = () => {} } = {}) {
    this.basePath = basePath;
    this.createAudio = createAudio;
    this.onError = onError;
    this.voices = new Map();     // key -> { audio, cueId, playing }
    this.lengths = new Map();    // sound -> seconds, or null while it is being read
    this.silenced = new Set();   // cues hushed by hand, until they end or the session jumps
    this.volume = 1;
    this.muted = false;
    this.lastElapsed = null;
    this.previewing = null;      // { cue, startedAt }
  }

  setOutput(volume, muted) {
    this.volume = volume;
    this.muted = muted;
  }

  update(cues, elapsed) {
    if (this.lastElapsed !== null && Math.abs(elapsed - this.lastElapsed) > JUMP_SECONDS) {
      this.silenced.clear();
      this.#drop((voice) => voice.cueId !== PREVIEW);
    }
    this.lastElapsed = elapsed;
    const active = activeCues(cues, elapsed);
    for (const id of this.silenced) {
      if (!active.some((cue) => cue.id === id)) this.silenced.delete(id);
    }
    const wanted = new Set();
    for (const cue of active) {
      if (!this.silenced.has(cue.id)) this.#sound(cue, cue.id, elapsed - cue.time, wanted);
    }
    this.#drop((voice, key) => voice.cueId !== PREVIEW && !wanted.has(key));
  }

  // The session is paused: everything stays where it is, ready for the next update().
  pause() {
    this.voices.forEach((voice) => {
      if (voice.cueId === PREVIEW) return;
      voice.playing = false;
      voice.audio.pause();
    });
  }

  // The session is over.
  stop() {
    this.silenced.clear();
    this.lastElapsed = null;
    this.#drop((voice) => voice.cueId !== PREVIEW);
  }

  // Silence now, without stopping the session: what comes later will sound.
  hush() {
    this.voices.forEach((voice) => { if (voice.cueId !== PREVIEW) this.silenced.add(voice.cueId); });
    this.#drop(() => true);
    this.previewing = null;
  }

  startPreview(cue, now) {
    this.stopPreview();
    this.previewing = { cue, startedAt: now };
    this.updatePreview(now);
  }

  updatePreview(now) {
    if (!this.previewing) return;
    const { cue, startedAt } = this.previewing;
    const offset = (now - startedAt) / 1000;
    if (offset >= cue.duration) { this.stopPreview(); return; }
    const wanted = new Set();
    this.#sound(cue, PREVIEW, offset, wanted);
    this.#drop((voice, key) => voice.cueId === PREVIEW && !wanted.has(key));
  }

  stopPreview() {
    this.previewing = null;
    this.#drop((voice) => voice.cueId === PREVIEW);
  }

  #sound(cue, id, offset, wanted) {
    const loops = cueLoops(cue);
    const length = this.lengths.get(cue.sound);
    // Deep into a loop, the place in the file depends on its length: find it out before starting.
    if (loops && !length && offset > 1 && ![...this.voices.values()].some((v) => v.cueId === id)) {
      this.#measure(cue.sound);
      return;
    }
    for (const { pass, position, gain } of passes(offset, length || Infinity, loops)) {
      const key = `${id}|${cue.sound}|${pass}`;
      wanted.add(key);
      const voice = this.voices.get(key) ?? this.#open(key, id, cue.sound, position);
      voice.audio.volume = this.muted ? 0
        : Math.max(0, Math.min(1, (cue.volume / 100) * envelope(cue, offset) * gain * this.volume));
      if (!voice.playing && !voice.audio.ended) {
        voice.playing = true;
        voice.audio.play()?.catch?.((error) => {
          if (error?.name === 'NotAllowedError' && this.voices.get(key) === voice) this.#fail(cue.sound, 'blocked');
        });
      }
    }
  }

  #open(key, cueId, sound, position) {
    const audio = this.createAudio();
    const voice = { audio, cueId, playing: false };
    audio.preload = 'auto';
    audio.addEventListener('loadedmetadata', () => this.lengths.set(sound, audio.duration), { once: true });
    audio.addEventListener('error', () => {
      if (this.voices.get(key) === voice) this.#fail(sound, 'missing');
    }, { once: true });
    audio.src = this.basePath + sound;
    if (position > 0.3) audio.currentTime = position;
    this.voices.set(key, voice);
    return voice;
  }

  #measure(sound) {
    if (this.lengths.has(sound)) return;
    this.lengths.set(sound, null);
    const audio = this.createAudio();
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', () => this.lengths.set(sound, audio.duration), { once: true });
    audio.addEventListener('error', () => this.#fail(sound, 'missing'), { once: true });
    audio.src = this.basePath + sound;
  }

  // Told once per sound: update() will keep asking for it.
  #fail(sound, reason) {
    const seen = `${reason}|${sound}`;
    this.failed ??= new Set();
    if (this.failed.has(seen)) return;
    this.failed.add(seen);
    this.onError(reason, sound);
  }

  #drop(matches) {
    this.voices.forEach((voice, key) => {
      if (!matches(voice, key)) return;
      this.voices.delete(key);
      voice.audio.pause();
      voice.audio.removeAttribute?.('src');   // stops the download too
      voice.audio.load?.();
    });
  }
}
