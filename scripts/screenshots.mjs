// Screenshots for docs/guide, from the production build served by `pnpm exec vite preview --port 4173`.
// Firefox, English, muted. Run by hand when the interface changes: `node scripts/screenshots.mjs`.
// Needs Playwright (not a dependency of the project): set PLAYWRIGHT to the path of its index.mjs.

const { firefox } = await import(process.env.PLAYWRIGHT ?? '@playwright/test');

const url = process.env.URL ?? 'http://127.0.0.1:4173/sadhana/';
const out = 'docs/guide/img/';
const browser = await firefox.launch({ firefoxUserPrefs: { 'media.volume_scale': '0.0' } });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' })).newPage();
const click = (name) => page.getByRole('button', { name, exact: true }).first().click();

await page.goto(url);
await page.waitForTimeout(2000);
// A preset with English names for the cues.
await click('Remember');
await page.getByRole('article').filter({ hasText: 'Morning meditation' }).getByRole('button', { name: 'Load' }).click();
await click('Practice');
await page.waitForTimeout(800);
await click('Start or resume session');
await page.waitForTimeout(4000);
await page.screenshot({ path: `${out}practice.png` });
await click('Zen mode');
await page.waitForTimeout(1000);
await page.screenshot({ path: `${out}zen.png` });
await page.keyboard.press('Escape');
await page.waitForTimeout(500);

await click('Design');
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}design.png` });
await page.getByRole('complementary', { name: 'Cue editor' }).screenshot({ path: `${out}cue-editor.png` });

await click('Remember');
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}remember.png` });

await browser.close();
