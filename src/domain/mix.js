// What should be sounding at a given instant of the session. Pure: the player asks this many times a
// second and makes the speakers match, so pausing, seeking, muting and editing need no code of their own.

const LOOP_FADE_SECONDS = 4;

// Ambient beds repeat until the cue ends; a bell or a voice sounds once. A cue can say otherwise.
export function cueLoops(cue) {
  return cue.loop ?? cue.sound.startsWith('ambient/');
}

export function activeCues(cues, elapsed) {
  return cues.filter((cue) => elapsed >= cue.time && elapsed < cue.time + cue.duration);
}

// Fade in and out of the cue as a whole, 0 to 1.
export function envelope(cue, offset) {
  const rise = cue.fadeIn > 0 ? offset / cue.fadeIn : 1;
  const fall = cue.fadeOut > 0 ? (cue.duration - offset) / cue.fadeOut : 1;
  return Math.max(0, Math.min(1, rise, fall));
}

// Which passes over the audio file sound at `offset`, where in the file each one is, and how loud.
// Two passes overlap around the seam: MP3 files carry silence at both ends, and a plain loop would
// let it through. Equal-power, because the two passes are different moments of the same recording.
export function passes(offset, fileSeconds, loops) {
  if (!loops || !Number.isFinite(fileSeconds)) {
    return offset < (fileSeconds || Infinity) ? [{ pass: 0, position: offset, gain: 1 }] : [];
  }
  const fade = Math.min(LOOP_FADE_SECONDS, fileSeconds / 4);
  const period = fileSeconds - fade;
  const current = Math.floor(offset / period);
  const position = offset - current * period;
  const result = [{ pass: current, position, gain: 1 }];
  if (current > 0 && position < fade) {
    const angle = (position / fade) * (Math.PI / 2);
    result[0].gain = Math.sin(angle);
    result.push({ pass: current - 1, position: position + period, gain: Math.cos(angle) });
  }
  return result;
}
