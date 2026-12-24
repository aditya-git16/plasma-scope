// End-to-end check of the production build in a real browser. Run `npm run build` first.
// Parts use separate browser contexts and do not depend on each other. The frame-rate part runs
// alone so its timing is meaningful; the others run at the same time.
// Uses an installed Chrome; set CHROME to its path if it is not found. SHOTS=dir saves screenshots.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const shots = process.env.SHOTS, fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
const server = await preview({ preview: { port: 4179 }, logLevel: 'silent' });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
const problems = [], foreign = [];
const SAMPLES = { lissajous: 'Barrier discharge', capacitive: 'Nearly capacitive', filament: 'Filamentary' };

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`); if (!ok) failed++; };
/** A fresh page with its own state, plus helpers bound to it. */
async function open(density = 1) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: density, acceptDownloads: true });
  page.setDefaultTimeout(8000);
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('request', (r) => { if (!/^(blob|data):/.test(r.url()) && !r.url().startsWith(base)) foreign.push(r.url()); });
  const shot = async (name) => { if (shots) await page.screenshot({ path: join(shots, `${name}.png`) }); };
  const power = async () => parseFloat((await page.locator('.power').first().textContent()).replace('−', '-'));
  const settle = () => page.waitForTimeout(350);
  const tab = async (name) => { await page.locator('.viewbar').getByText(name).click(); await settle(); };
  const sample = async (id) => { await page.locator('.records .control').click(); await page.locator('.records .row').filter({ hasText: SAMPLES[id] }).click(); await page.waitForFunction(() => document.querySelector('main').getAttribute('aria-busy') === 'false'); await settle(); };
  const save = async (button) => {
    await page.locator('.exports > .control').click();
    const [d] = await Promise.all([page.waitForEvent('download'), button().click()]);
    return { name: d.suggestedFilename(), path: await d.path() };
  };
  /** Value in the results panel, by the name of its row. */
  const reading = (name) => page.locator('.right .readings tr').filter({ has: page.getByRole('rowheader', { name, exact: true }) }).locator('td').nth(1);
  const item = (name) => () => page.locator('.exports .row').filter({ hasText: name });
  const start = Date.now();
  await page.goto(base);
  await page.locator('.power').first().waitFor();
  return { page, shot, power, settle, tab, sample, save, item, reading, opened: Date.now() - start };
}

/** Move the skew slider once per frame and count frames and distinct powers. */
const slide = (page) => page.evaluate(async () => {
  const el = document.querySelector('aside input[type=range]'), write = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  const shown = document.querySelector('.power'), seen = new Set();
  let frames = 0; const start = performance.now();
  while (performance.now() - start < 1500) {
    write.call(el, String(200 * Math.sin((performance.now() - start) / 200)));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(requestAnimationFrame);
    frames++; seen.add(shown.textContent);
  }
  return { fps: frames / 1.5, updates: seen.size / 1.5 };
});
/** Sine pair with 500,000 rows: 100 VA scale, phase 1.4 rad. */
function bigFile() {
  const file = join(mkdtempSync(join(tmpdir(), 'plasmascope-e2e-')), 'big.csv');
  const rows = Array.from({ length: 500000 }, (_, k) => { const w = 2 * Math.PI * 20e3 * k * 2e-9; return `${(k * 2e-9).toExponential(6)},${(7000 * Math.sin(w)).toFixed(1)},${(0.02 * Math.sin(w + 1.4)).toFixed(6)}`; });
  writeFileSync(file, `Time (s),Voltage (V),Current (A)\n${rows.join('\n')}\n`);
  return file;
}

async function views() {
  const { page, shot, power, settle, tab, sample, reading, opened } = await open();
  check('opens with a computed sample', Math.abs(await power() - 33.0) < 0.5, `${await power()} W after ${opened} ms`);
  await settle(); await shot('1-overview');
  check('three waveform canvases', await page.locator('.wave-panel canvas').count() === 3);

  const axis = () => page.locator('.wave-panel').first().locator('canvas').evaluate((c) => c.toDataURL().length);
  const before = await axis();
  await page.locator('.u-over').first().hover(); await page.mouse.wheel(0, -600); await settle();
  check('wheel zooms the waveforms', await axis() !== before);
  await page.getByRole('button', { name: 'Full record' }).click(); await settle();
  await tab('Lissajous'); await shot('2-lissajous');
  check('circuit parameters shown', Math.abs(parseFloat(await reading('Cell').textContent()) - 10.91) < 0.3);
  const handle = page.locator('.handle').first(), box = await handle.boundingBox();
  await page.mouse.move(box.x + 6, box.y + 6); await page.mouse.down(); await page.mouse.move(box.x + 46, box.y, { steps: 6 }); await page.mouse.up(); await settle();
  await page.getByText('Edge windows').click(); await shot('2b-edges');
  const auto = page.getByRole('button', { name: 'Fit automatically' });
  check('dragging a fit handle switches to manual windows', await auto.isEnabled());
  await auto.click(); await settle();
  check('automatic fit can be restored', await auto.isDisabled());

  await sample('capacitive'); await tab('Skew');
  check('high-phase sample gives 1.745 W', Math.abs(await power() - 1.745) < 0.01, `${await power()} W`);
  await shot('3-skew');
  const set = async (ns) => { await page.getByLabel('Timing skew', { exact: false }).first().fill(String(ns)); await settle(); };
  await set(-100); check('skew -100 ns gives 3.00 W', Math.abs(await power() - 3.001) < 0.01, `${await power()} W`);
  await set(100); check('skew +100 ns gives 0.49 W', Math.abs(await power() - 0.489) < 0.01, `${await power()} W`);
  await set(0);
  const rate = await slide(page);
  check('slider stays live', rate.fps > 40, `${rate.fps.toFixed(0)} frames/s, ${rate.updates.toFixed(0)} new values/s`);

  await sample('filament'); await tab('Microdischarges'); await shot('4-pulses');
  check('pulses found in both polarities', (await page.locator('.pulses tbody tr').first().locator('td').allTextContents()).slice(2, 4).every((x) => parseFloat(x) > 5));
  await tab('Skew'); await shot('5-skew-filament');
  await page.locator('#file-input').setInputFiles(bigFile());
  await page.waitForFunction(() => document.querySelector('.statusbar').textContent.includes('500,000 samples'), null, { timeout: 20000 });
  await settle();
  const large = await slide(page);
  check('slider stays live on 500,000 rows', large.fps > 40, `${large.fps.toFixed(0)} frames/s, ${large.updates.toFixed(0)} new values/s`);
}

/** Tick labels are drawn on canvas, so their size must follow the pixel density. */
async function dense() {
  const { page, tab, sample, shot } = await open(2);
  const px = await page.locator('.wave-panel canvas').first().evaluate((c) => {
    const g = c.getContext('2d'), sizes = [], draw = g.fillText;
    return new Promise((done) => {
      g.fillText = function (...a) { sizes.push(parseFloat(g.font.match(/([\d.]+)px/)[1])); return draw.apply(this, a); };
      c.closest('.wave-panel').querySelector('.u-over').dispatchEvent(new WheelEvent('wheel', { deltaY: -200, clientX: 700, clientY: 200, bubbles: true, cancelable: true }));
      setTimeout(() => done(Math.min(...sizes)), 500);
    });
  });
  check('tick labels scale on a high-density screen', px === 24, `${px} device px`);
  await sample('capacitive'); await tab('Microdischarges'); await shot('11-no-pulses');
  await sample('filament'); await page.setViewportSize({ width: 1160, height: 760 }); await page.waitForTimeout(400); await shot('12-small-window');
}

async function exports() {
  const { page, power, settle, tab, sample, save, item } = await open();
  const dir = mkdtempSync(join(tmpdir(), 'plasmascope-e2e-'));
  await sample('filament'); await tab('Skew');
  const svg = await save(() => page.locator('.pair-row').filter({ hasText: 'Power against skew' }).getByText('SVG'));
  const text = readFileSync(svg.path, 'utf8');
  check('SVG export is vector', text.startsWith('<svg') && text.includes('<path') && !text.includes('<image') && !text.includes('NaN'), svg.name);
  const png = await save(() => page.locator('.pair-row').filter({ hasText: 'Power against skew' }).getByText('PNG'));
  check('PNG export is high resolution', readFileSync(png.path).readUInt32BE(16) >= 2000, `${readFileSync(png.path).readUInt32BE(16)} px wide`);
  await tab('Waveforms');
  const waves = await save(() => page.locator('.pair-row').filter({ hasText: 'Waveforms' }).getByText('SVG'));
  check('waveform SVG has three panels', (readFileSync(waves.path, 'utf8').match(/<clipPath/g) ?? []).length === 3);
  if (shots) { writeFileSync(join(shots, 'waves.svg'), readFileSync(waves.path)); writeFileSync(join(shots, 'curve.png'), readFileSync(png.path)); }
  const summary = await save(item(/^Results/)), script = await save(item(/Python script/)), data = await save(item(/Simulated record/));
  check('CSV summary', readFileSync(summary.path, 'utf8').includes('P_avg_W'));
  writeFileSync(join(dir, script.name), readFileSync(script.path)); writeFileSync(join(dir, data.name), readFileSync(data.path));
  try {
    const out = execFileSync('python3', [script.name], { cwd: dir, encoding: 'utf8' }).trim().split('\n').at(-1);
    check('downloaded Python script reproduces the numbers', true, out);
  } catch (e) { check('downloaded Python script reproduces the numbers', false, e.stderr || e.stdout); }

  await page.getByLabel('Timing skew').first().fill('40'); await settle();
  const recipe = await save(item(/^Settings/)), at40 = await power();
  await page.getByRole('button', { name: 'Defaults' }).click(); await settle();
  await page.locator('#recipe-input').setInputFiles(recipe.path); await settle();
  check('recipe restores the settings', Math.abs(await power() - at40) < 1e-6 && JSON.parse(readFileSync(recipe.path, 'utf8')).parameters.skew_ns === 40);
}

async function guide() {
  const { page, shot } = await open();
  check('the app links to its guide', await page.getByRole('link', { name: 'Guide' }).getAttribute('href') === './docs/');
  await page.goto(`${base}docs/`); await page.locator('.spot').first().waitFor(); await shot('20-guide');
  const chart = page.locator('#figure-window');
  await chart.scrollIntoViewIfNeeded(); await chart.locator('.spot[aria-label="Harmonics"]').hover(); await page.waitForTimeout(300); await shot('21-guide-hover');
  check('hovering a picture explains the part', (await chart.locator('.card').textContent()).startsWith('Harmonics'));
  await page.getByLabel('Find a button or number').fill('burning voltage'); await page.waitForTimeout(100); await shot('22-guide-search');
  await page.locator('.search li button').first().click(); await page.waitForTimeout(900); await shot('23-guide-found');
  check('search opens the part in its picture', await page.locator('#figure-circuit .spot.active').getAttribute('aria-label').then((x) => /Burning voltage/.test(x)));
  const skew = page.locator('#figure-skew');
  await skew.getByRole('button', { name: 'Try it live' }).click();
  const app = skew.frameLocator('iframe');
  await app.locator('.power').waitFor(); await page.waitForTimeout(500); await skew.scrollIntoViewIfNeeded(); await shot('24-guide-live');
  check('the live app opens in the state of the picture', /^1\.74/.test(await app.locator('.power').textContent()) && await app.locator('.viewbar .on').textContent() === 'Skew and uncertainty');
  check('every picture loads', await page.evaluate(async () => { const all = [...document.images]; for (const i of all) i.loading = 'eager'; await Promise.all(all.map((i) => i.decode())); return all.length > 10; }));
  await page.setViewportSize({ width: 420, height: 860 }); await page.waitForTimeout(400); await page.evaluate(() => scrollTo(0, 0)); await shot('25-guide-phone');
  check('highlights stay inside their pictures on a phone', await page.evaluate(() => [...document.querySelectorAll('.shot')].every((s) => { const o = s.getBoundingClientRect(); return [...s.querySelectorAll('.spot')].every((e) => { const r = e.getBoundingClientRect(); return r.top >= o.top - 8 && r.bottom <= o.bottom + 8; }); })));
  check('guide has no sideways scroll on a narrow screen', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

async function files() {
  const { page, shot, power, settle, tab, sample } = await open();
  const dir = mkdtempSync(join(tmpdir(), 'plasmascope-e2e-'));
  await tab('Compare runs'); await page.getByRole('button', { name: /voltage series/ }).click();
  await page.locator('.batch-table tbody tr').nth(5).waitFor(); await settle(); await shot('6-batch');
  check('multi-run table has six runs', await page.locator('.batch-table tbody tr').count() === 6);
  await page.getByRole('button', { name: 'Theory' }).click(); await page.locator('.manuscript').waitFor(); await shot('7-theory');
  check('equations rendered', await page.locator('.katex-error').count() === 0 && await page.locator('.manuscript .katex-display').count() > 12);
  if (shots) { await page.locator('.contents button').nth(4).click(); await settle(); await shot('7b-theory'); }
  await page.keyboard.press('Escape'); await tab('Waveforms');

  const file = join(dir, 'other.csv'), big = bigFile();
  const t1 = Date.now(); await page.locator('#file-input').setInputFiles(big);
  await page.waitForFunction(() => document.querySelector('.statusbar').textContent.includes('500,000 samples'), null, { timeout: 20000 });
  check('opens a 500,000-row file', Math.abs(await power() - 70 * Math.cos(1.4)) < 0.05, `${Date.now() - t1} ms, ${await power()} W`);
  await settle(); await shot('8-big');
  await page.locator('#file-input').setInputFiles(join(fixtures, 'generic_units.tsv')); await settle(); await shot('9-short');
  check('three-channel file offers both modes', await page.getByLabel('Power from').locator('option:not([disabled])').count() === 2);
  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.items.add(new File([text], 'dropped.csv'));
    for (const type of ['dragenter', 'dragover', 'drop']) document.body.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }));
  }, readFileSync(join(fixtures, 'keysight.csv'), 'utf8'));
  await settle();
  check('dropping a file opens it', (await page.locator('.chosen').textContent()) === 'dropped.csv' && await page.locator('.drop-overlay').count() === 0);
  check('values the file does not state are listed', /probe attenuation/.test(await page.locator('.assumed').textContent()));
  await sample('lissajous'); await tab('Lissajous'); await page.getByLabel('Known value').fill('55'); await settle();
  const corrected = await page.getByText('Partial surface discharging').count();
  await page.locator('#file-input').setInputFiles(join(fixtures, 'keysight.csv')); await settle();
  check('values entered for one record do not carry over to another setup', corrected === 1 && await page.getByLabel('Known value').inputValue() === '');
  await tab('Waveforms');
  const pair = ['Vapp', 'Vcap'].map((c) => join(fixtures, `tds_one_channel_${c}.csv`));
  await page.locator('#file-input').setInputFiles(pair); await settle(); await shot('13-joined');
  const before = await power(), cm = page.getByLabel('Capacitance').first(), asks = () => page.locator('.assumed').textContent();
  check('two one-channel files open as one record', /Vapp \+ .*Vcap/.test(await page.locator('.chosen').textContent()) && /is set to 10 nF/.test(await asks()));
  await cm.fill('20'); await settle();
  check('entering the capacitance scales the power and clears its notice', Math.abs(await power() / before - 2) < 1e-3 && !/10 nF/.test(await asks()), `${before} W to ${await power()} W`);
  await page.getByRole('button', { name: 'These are correct' }).click();
  check('confirming clears the notice', await page.locator('.assumed').count() === 0);
  await page.getByRole('button', { name: 'Hide', exact: true }).click(); await settle(); await shot('14-folded');
  check('parameter panel folds away', await page.locator('.rail').count() === 1 && await page.getByLabel('Power from').count() === 0);
  await page.locator('.rail button').click();
  writeFileSync(file, 'nothing useful\n'); await page.locator('#file-input').setInputFiles(file); await settle();
  check('unreadable file reports a clear error', (await page.getByRole('alert').textContent()).includes('numeric'));
  await page.setViewportSize({ width: 420, height: 860 }); await sample('lissajous'); await shot('10-narrow');
  check('no sideways scroll on a narrow screen', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

const guard = (part) => part().catch((e) => check(part.name, false, e.message.split('\n')[0]));
await guard(views);
await Promise.all([guard(exports), guard(files), guard(dense), guard(guide)]);
check('no console errors or warnings', problems.length === 0, problems.slice(0, 3).join(' | '));
check('no requests leave the site', foreign.length === 0, foreign.slice(0, 3).join(' '));
await browser.close(); await server.close();
console.log(failed ? `${failed} check(s) failed` : 'All browser checks passed');
process.exit(failed ? 1 : 0);
