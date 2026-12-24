// The production build in a real browser. Vitest covers the rules; this covers sound, storage and keyboard.
// Playwright is not a dependency of the project:
//   pnpm build
//   PLAYWRIGHT=file:///path/to/playwright/index.mjs node --test tests/browser.mjs     # Firefox
//   BROWSER=chrome PLAYWRIGHT=... node --test tests/browser.mjs
// Both are launched muted.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const pw = await import(process.env.PLAYWRIGHT ?? '@playwright/test');
const chrome = process.env.BROWSER === 'chrome';
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' };
let server, browser, url;

before(async () => {
  server = createServer((req, res) => {
    const path = decodeURIComponent(req.url.split('?')[0]).replace('/sadhana/', '') || 'index.html';
    if (!existsSync(dist + path)) { res.writeHead(404).end(); return; }
    const type = { 'content-type': TYPES[extname(path)] };
    const { size } = statSync(dist + path);
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
    if (!range) { res.writeHead(200, { ...type, 'content-length': size, 'accept-ranges': 'bytes' }); createReadStream(dist + path).pipe(res); return; }
    const start = Number(range[1]), end = range[2] ? Number(range[2]) : size - 1;
    res.writeHead(206, { ...type, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
    createReadStream(dist + path, { start, end }).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${server.address().port}/sadhana/`;
  browser = chrome
    ? await pw.chromium.launch({ channel: 'chrome', args: ['--mute-audio'] })
    : await pw.firefox.launch({ firefoxUserPrefs: { 'media.volume_scale': '0.0' } });
});
after(async () => { await browser.close(); server.closeAllConnections(); server.close(); });

const cue = (id, sound, time, duration, more = {}) => ({ id, name: id, kind: 'bell', icon: 'bell', color: '#f6a133', sound, time, duration, volume: 100, fadeIn: 0, fadeOut: 0, instruction: '', instructionDuration: 5, notes: '', ...more });
const RAIN = 'ambient/rain-window.mp3';
const GONG = 'bells/gong-deep.mp3';
const draft = (cues, durationSeconds) => ({ 'sadhana.draft': { cues, durationSeconds, preset: null } });

async function open(t, stored = {}, { locale = 'en-US', init, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale, ...options });
  t.after(() => context.close());
  const page = await context.newPage();
  page.problems = [];
  page.on('pageerror', (e) => page.problems.push(e.message));
  await page.addInitScript(() => {
    const Real = window.Audio;
    window.audios = [];
    window.Audio = function Audio(...args) { const a = new Real(...args); window.audios.push(a); return a; };
    window.sounding = () => window.audios.filter((a) => !a.paused && !a.ended && a.src).map((a) => a.src.split('/').pop());
  });
  if (init) await page.addInitScript(init);
  await page.goto(url);
  if (Object.keys(stored).length) {
    // Written on a page of the same site without the app, which saves its own state when it closes.
    await page.goto(url + 'favicon.svg');
    await page.evaluate((items) => Object.entries(items).forEach(([k, v]) => localStorage.setItem(k, JSON.stringify(v))), stored);
    await page.goto(url);
  }
  await page.locator('.timer-readout').waitFor();
  await page.evaluate(() => new Promise((r) => setTimeout(r, 120)));   // React attaches the keyboard after painting
  return page;
}
async function until(fn, want, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const got = await fn();
    try { assert.deepEqual(got, want); return; } catch (e) { if (Date.now() > end) throw e; }
    await new Promise((r) => setTimeout(r, 50));
  }
}
const sounding = (page) => page.evaluate(() => sounding());
const button = (page, name) => page.getByRole('button', { name, exact: true }).first();
const start = (page) => button(page, 'Start or resume session').click();
const stored = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const readout = (page) => page.locator('.timer-readout').textContent();
async function forward(page, steps) { for (let i = 0; i < steps; i += 1) await page.keyboard.press('ArrowRight'); }

test('a background goes on after the end of its file, at the right place', async (t) => {
  const page = await open(t, draft([cue('rain', RAIN, 0, 1200)], 1200));
  await start(page);
  await until(() => sounding(page), ['rain-window.mp3']);
  await forward(page, 20);   // 300 s into a file of 147
  await until(async () => (await readout(page)) <= '15:00', true);
  await page.waitForFunction(() => sounding().length === 1 && audios.find((a) => !a.paused).duration, null, { timeout: 8000 });
  await until(async () => {
    const { time, length, left } = await page.evaluate(() => {
      const a = audios.find((x) => !x.paused);
      const [m, s] = document.querySelector('.timer-readout').textContent.split(':').map(Number);
      return { time: a.currentTime, length: a.duration, left: m * 60 + s };
    });
    return Math.abs(time - (1200 - left - 2 * (length - 4))) < 2;
  }, true);
});

test('the sound crosses the end of the file without a gap', async (t) => {
  const page = await open(t, draft([cue('rain', RAIN, 0, 1200)], 1200));
  await start(page);
  await forward(page, 9);    // 135 s: the second pass comes in at 143
  await until(() => page.evaluate(() => sounding().length), 2, 14000);
  const volumes = await page.evaluate(() => audios.filter((a) => !a.paused).map((a) => a.volume));
  assert.ok(volumes.every((v) => v < 1));
  await until(() => page.evaluate(() => sounding().length), 1, 8000);
  assert.ok(await page.evaluate(() => audios.find((a) => !a.paused).currentTime) < 8);
});

test('pausing stops the sound and resuming goes on from there', async (t) => {
  const page = await open(t, draft([cue('rain', RAIN, 0, 600)], 600));
  await start(page);
  await until(() => page.evaluate(() => audios.some((a) => a.currentTime > 1)), true);
  await button(page, 'Pause session').click();
  await until(() => sounding(page), []);
  const at = await page.evaluate(() => audios.at(-1).currentTime);
  await start(page);
  await until(() => sounding(page), ['rain-window.mp3']);
  assert.ok(await page.evaluate(() => audios.at(-1).currentTime) >= at);
});

test('skipping plays only what sounds there; going back stops what has not started', async (t) => {
  const page = await open(t, draft([cue('a', GONG, 5, 10), cue('b', 'bells/zen-gong.mp3', 20, 10), cue('c', RAIN, 40, 60)], 600));
  await start(page);
  await forward(page, 3);
  await until(() => sounding(page), ['rain-window.mp3']);
  assert.equal(await page.evaluate(() => audios.filter((a) => /gong/.test(a.src) && a.played.length).length), 0);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await until(() => sounding(page), ['zen-gong.mp3'], 12000);
});

test('what starts muted is heard when the mute is lifted', async (t) => {
  const page = await open(t, { ...draft([cue('rain', RAIN, 0, 600)], 600), 'sadhana.settings': { muted: true, masterVolume: 50 } });
  await start(page);
  await until(() => sounding(page), ['rain-window.mp3']);
  assert.equal(await page.evaluate(() => audios.at(-1).volume), 0);
  await button(page, 'Audio').click();
  await page.getByLabel('Mute').uncheck();
  await until(() => page.evaluate(() => audios.at(-1).volume), 0.5);
});

test('a fade-in completes without animation frames, as in a hidden tab', async (t) => {
  const page = await open(t, draft([cue('rain', RAIN, 0, 600, { fadeIn: 2 })], 600), { init: () => { window.requestAnimationFrame = () => 0; } });
  await start(page);
  await until(() => page.evaluate(() => audios.at(-1)?.volume), 0.8, 5000);
});

test('the screen is kept on while the session runs', async (t) => {
  const page = await open(t, draft([cue('a', GONG, 0, 10)], 600), {
    init: () => {
      window.locks = 0;
      Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { window.locks += 1; return { release: async () => { window.locks -= 1; } }; } } });
    },
  });
  await start(page);
  await until(() => page.evaluate(() => locks), 1);
  await button(page, 'Pause session').click();
  await until(() => page.evaluate(() => locks), 0);
});

test('changing mode does not cut the session, and it is saved once when it ends', async (t) => {
  const page = await open(t, draft([cue('a', GONG, 0, 10), cue('b', GONG, 30, 10)], 120));
  await start(page);
  await forward(page, 7);
  await page.keyboard.press('3');
  await page.waitForTimeout(400);
  await page.keyboard.press('1');
  await button(page, 'Pause session').waitFor();
  await forward(page, 1);
  await until(async () => (await stored(page, 'sadhana.sessions')).length, 1);
  await page.keyboard.press('2');
  await page.locator('.track-row').nth(1).click();
  await page.locator('.track-row').nth(0).click();
  await page.waitForTimeout(300);
  assert.equal((await stored(page, 'sadhana.sessions')).length, 1);
  assert.deepEqual(await sounding(page), []);
});

test('the texts of the app presets can be changed', async (t) => {
  const page = await open(t);
  await page.keyboard.press('3');
  await page.getByRole('article').filter({ hasText: 'Morning meditation' }).getByRole('button', { name: 'Load' }).click();
  await page.keyboard.press('2');
  assert.equal(await page.getByLabel('Preset name').inputValue(), 'Morning meditation');
  await page.getByLabel('Instruction').fill('My own words');
  await page.getByLabel('Preset name').fill('My morning');
  await button(page, 'Save preset').click();
  assert.equal(await page.getByLabel('Instruction').inputValue(), 'My own words');
  await page.keyboard.press('Escape');
  await button(page, 'Remember').click();
  assert.equal(await page.getByRole('article').first().getByRole('heading').textContent(), 'My morning');
  await page.reload();
  await page.locator('.timer-preset-name').waitFor();
  assert.equal(await page.locator('.timer-preset-name').textContent(), 'My morning');
});

test('a damaged import changes nothing, and a good one adds to what there is', async (t) => {
  const page = await open(t);
  await button(page, 'Settings').click();
  const box = page.getByLabel('Paste exported JSON here');
  await box.fill('{"presets":[null]}');
  await box.blur();
  assert.equal((await stored(page, 'sadhana.presets')).length, 12);
  await button(page, 'Import').click();
  await until(() => page.locator('.notice').textContent(), 'There is nothing to import in that text');
  await box.fill(JSON.stringify({ presets: [{ id: 'x', name: 'Mine', durationSeconds: 60, cues: [cue('a', GONG, 0, 10)] }], sessions: [null] }));
  await button(page, 'Import').click();
  await until(() => page.locator('.notice').textContent(), 'Imported: 1 presets, 0 sessions');
  assert.equal((await stored(page, 'sadhana.presets')).length, 13);
  const broken = await open(t, { 'sadhana.presets': [null, { id: 'x' }], 'sadhana.sessions': [null], 'sadhana.draft': { cues: [null] }, 'sadhana.settings': 3 });
  await broken.locator('.timer-readout').waitFor();
  await broken.keyboard.press('3');
  assert.equal(await broken.getByRole('article').count(), 12);
  assert.deepEqual([page.problems, broken.problems], [[], []]);
});

test('settings and unsaved cues survive a reload', async (t) => {
  const page = await open(t);
  await button(page, 'Theme').click();
  await button(page, 'Use high contrast').click();
  await button(page, 'Rose').click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('2');
  await button(page, 'Add').click();
  await page.getByLabel('Name', { exact: true }).fill('Mine');
  await page.getByLabel('Duration').fill('31');
  await page.getByLabel('Duration').press('Enter');
  await page.reload();
  assert.equal(await page.locator('main').getAttribute('class'), 'workspace mode-practice theme-contrast');
  assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--accent')), '#e07070');
  assert.equal(await readout(page), '31:00');
  assert.equal(await page.locator('.practice-cue').filter({ hasText: 'Mine' }).count(), 1);
});

test('all the sessions can be seen', async (t) => {
  const sessions = Array.from({ length: 11 }, (_, i) => ({ id: `s${i}`, cueName: `n${i}`, durationSeconds: 600, createdAt: '2026-01-01T00:00:00Z' }));
  const page = await open(t, { 'sadhana.sessions': sessions });
  await page.keyboard.press('3');
  assert.equal(await page.locator('.recent-card').count(), 4);
  await button(page, 'View all (11)').click();
  assert.equal(await page.locator('.recent-card').count(), 11);
});

test('undoing a drag goes back to where it started', async (t) => {
  const page = await open(t, draft([cue('a', GONG, 60, 10), cue('b', GONG, 300, 10)], 600));
  await page.keyboard.press('2');
  const marker = page.locator('.cue-marker').nth(1);
  const time = () => marker.locator('strong').textContent();
  const drag = async (dx) => {
    const box = await marker.locator('span').first().boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + dx, box.y + 8, { steps: 30 });
    await page.mouse.up();
  };
  await drag(100);
  const first = await time();
  assert.notEqual(first, '5:00');
  await drag(80);
  assert.notEqual(await time(), first);
  await button(page, 'Undo').click();
  assert.equal(await time(), first);
  await button(page, 'Undo').click();
  assert.equal(await time(), '5:00');
});

test('keyboard: a focused button keeps its keys, and browser shortcuts are left alone', async (t) => {
  const page = await open(t, draft([cue('a', GONG, 0, 10)], 600));
  await start(page);
  await page.keyboard.press('Space');                 // the mouse has let go of the button
  await button(page, 'Start or resume session').waitFor();
  await page.keyboard.press('Space');
  await button(page, 'Pause session').waitFor();
  await page.locator('.stop-button').focus();
  await page.keyboard.press('Space');
  await until(() => page.locator('.stop-button').isDisabled(), true);
  await page.evaluate(() => { document.activeElement.blur(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true })); });
  await page.waitForTimeout(150);
  assert.equal(await page.locator('.zen-overlay').count(), 0);
  await page.keyboard.press('f');
  assert.equal(await page.locator('.zen-overlay').count(), 1);
});

test('languages: only complete ones, English by default, names of cues included', async (t) => {
  const page = await open(t, {}, { locale: 'fr-FR' });
  assert.equal(await page.locator('.practice-cue span').first().textContent(), 'Opening bell');
  await button(page, 'Settings').click();
  assert.deepEqual(await page.locator('.settings-language option').allTextContents(), ['Español', 'English', 'Pāli']);
  await page.locator('.settings-language select').selectOption('es');
  assert.equal(await page.locator('.practice-cue span').first().textContent(), 'Campana inicial');
});

test('the last cue is not deleted, and says so', async (t) => {
  const page = await open(t, draft([cue('a', GONG, 0, 10)], 600));
  await page.keyboard.press('2');
  await button(page, 'Delete cue').click();
  await until(() => page.locator('.notice').textContent(), 'A session needs at least one cue');
  assert.equal(await page.locator('.cue-marker').count(), 1);
});

test('the playhead moves the start, also while paused', async (t) => {
  const page = await open(t, draft([cue('a', RAIN, 0, 600)], 600));
  await page.keyboard.press('2');
  await page.getByRole('slider', { name: 'Playback position' }).press('End');
  await page.getByRole('slider', { name: 'Playback position' }).press('ArrowLeft');
  await button(page, 'Play').click();
  await until(() => page.locator('.playback-elapsed').textContent(), '09:56');
  await button(page, 'Pause').click();
  await button(page, 'Back 15s').click();
  const at = await page.locator('.playback-elapsed').textContent();
  await button(page, 'Play').click();
  await page.waitForTimeout(500);
  const seconds = (text) => text.split(':').reduce((m, s) => m * 60 + Number(s), 0);
  assert.ok(Math.abs(seconds(await page.locator('.playback-elapsed').textContent()) - seconds(at)) <= 1);
});

test('fits a phone', async (t) => {
  const page = await open(t, {}, { viewport: { width: 375, height: 740 } });
  for (const key of ['1', '2', '3']) {
    await page.keyboard.press(key);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 375, key);
  }
});
