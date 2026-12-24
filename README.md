# sadhana

[![Release](https://img.shields.io/github/v/release/memoriainfinita/sadhana?style=flat&color=f6a133)](https://github.com/memoriainfinita/sadhana/releases)
[![Live demo](https://img.shields.io/badge/demo-live-f6a133?style=flat)](https://memoriainfinita.github.io/sadhana/)
[![License: GPL v3](https://img.shields.io/badge/license-GPLv3-blue.svg)](LICENSE)

Audiovisual/music app for guided sessions with audio, cues and practice history.

**Live:** https://memoriainfinita.github.io/sadhana/ · **Guide:** [how to use it](docs/guide/README.md)

![sadhana in Practice mode: a 24-minute session running, the countdown and the list of cues with the current one highlighted](docs/sadhana-demo.png)

## Modes

### Practice

Timer, cues and the active instruction. The screenshot above shows this mode.

### Design

Timeline with draggable cues, DAW-style fade clips, inspector.

![sadhana in Design mode: the session timeline with its cues and, on the right, the inspector for the selected cue](docs/sadhana-design.png)

### Remember

Presets and recent sessions.

![sadhana in Remember mode: the twelve presets on the left and the latest sessions on the right](docs/sadhana-remember.png)

## Stack

React 19 + Vite 6, pnpm.

## Scripts

```bash
pnpm dev     # development server
pnpm build   # production build
pnpm test    # tests (vitest)

# the production build in a browser, after pnpm build. Firefox; BROWSER=chrome for Chrome
PLAYWRIGHT=file:///path/to/playwright/index.mjs node --test tests/browser.mjs
```

The guide's screenshots come from `scripts/screenshots.mjs` (see its header), against `vite preview`.

## Features

- Twelve guided sessions seeded on first run, from a five-minute breathing reset to a fifty-minute focus block: crossfading ambient beds, layered singing bowls, and a body scan carrying a facilitator script in its cue notes.
- Ambient beds that repeat without a gap for as long as the cue lasts, fades, master volume. Pausing, skipping and muting apply to what is sounding.
- The screen stays on during a session, where the browser allows it.
- Presets, history, settings and the session you are editing are kept in the browser. Presets and history can be exported and imported.
- Homegrown i18n: Spanish and English, plus Pali as a partial easter egg. The texts of the presets are localized too; anything you write yourself is left untouched.
- Accessibility: keyboard operation, visible focus, WCAG 1.4.11.

## License

GPL-3.0. See `LICENSE`. It covers the code. The 52 sounds in `public/audio` are royalty-free recordings and are not covered by it.

## Credits

Developed by [@memoriainfinita](https://github.com/memoriainfinita) with the assistance of Claude (Anthropic): Opus 4.8, Sonnet 4.6 and Opus 5.
