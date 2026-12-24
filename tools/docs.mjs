// Makes the pictures and the Markdown of the guide from docs/content.ts and the running app.
// Run `npm run docs` after changing the app or the guide. It needs an installed Chrome; set CHROME to its path if it is not found.
// It fails if the guide names something that is not on screen, or if a control on screen is not explained.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url)), out = `${root}docs/images/`;
mkdirSync(out, { recursive: true });
const server = await createServer({ root, server: { port: 4192 }, logLevel: 'error' });
await server.listen();
const { figures } = await server.ssrLoadModule('/docs/content.ts'), { markdown } = await server.ssrLoadModule('/docs/markdown.ts');
const { simulateDbd, dbdTruth } = await server.ssrLoadModule('/src/core/samples.ts');
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
const problems = [];

/** A simulated record with current and monitor voltage that does not state its probe factors, like most real files. */
function unlabelled() {
  const s = simulateDbd({ ...dbdTruth, cycles: 6.4 }), rows = ['Time (s),Applied voltage (V),Current (V),Monitor (V)'];
  for (let k = 0; k < s.n; k++) rows.push(`${(k * s.dt).toExponential(8)},${s.v[k].toFixed(1)},${s.i[k].toExponential(4)},${(s.q[k] / 10e-9).toFixed(4)}`);
  return { name: 'simulated_three_channels.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n')) };
}

const LEFT = 'aside[aria-label="Parameters"]', RIGHT = 'aside[aria-label="Results"]';
const own = async (p) => { await p.locator('#file-input').setInputFiles(unlabelled()); await p.locator('.assumed').waitFor(); };
const unfold = async (p, ...names) => { for (const n of names) { const d = p.locator('.fold').filter({ has: p.locator(`summary:text-is("${n}")`) }); if (await d.getAttribute('open') === null) await d.locator('summary').click(); } };
/** Where each picture is taken: address, window height, preparation and the part to keep. */
const scenes = {
  window: { height: 900 },
  open: { height: 640, go: (p) => p.locator('.records .control').click(), keep: ['.records .control', '.records .sheet'], pad: 14 },
  assumed: { height: 900, go: own, keep: ['.viewbar', '.assumed'] },
  channels: { height: 1700, go: own, keep: ['.fold:has(summary:text-is("Channels and probes"))'] },
  parameters: { height: 1500, go: (p) => unfold(p, 'Advanced', 'Source file'), keep: [`${LEFT} > *`] },
  waveforms: { height: 1000, go: (p) => p.locator('.statusbar button', { hasText: 'Harmonics' }).click(), keep: ['article'] },
  results: { height: 1700, go: async (p) => { await own(p); await p.locator('.passed > summary').click(); await unfold(p, 'Cycle statistics'); }, keep: [`${RIGHT} > *`] },
  lissajous: { height: 960, go: async (p) => { await unfold(p, 'Edge windows'); await p.locator(`${LEFT} .property`, { hasText: 'Known value' }).locator('input').fill('55'); }, keep: [LEFT, 'article'] },
  circuit: { height: 1500, hash: 'view=lissajous&sample=lissajous', go: (p) => p.locator(`${LEFT} .property`, { hasText: 'Known value' }).locator('input').fill('55'), keep: [`${RIGHT} > *`] },
  skew: { height: 900, keep: [LEFT, 'article'] },
  budget: { height: 1300, hash: 'view=skew&sample=capacitive', keep: [`${RIGHT} > *`] },
  pulses: { height: 900, keep: [LEFT, 'article'] },
  'pulse-results': { height: 1300, hash: 'view=pulses&sample=filament', keep: [`${RIGHT} > *`] },
  compare: { height: 860, go: async (p) => { await p.getByRole('button', { name: 'Simulated voltage series' }).click(); await p.locator('.batch-table tbody tr').nth(5).waitFor(); } },
  export: { height: 640, go: (p) => p.locator('.exports .control').click(), keep: ['.exports .control', '.exports .sheet'], pad: 10 },
};

const union = (boxes) => { const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y)); return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y }; };
const encoder = await browser.newPage();
/** PNG to WebP, by way of a canvas in the browser. */
const webp = async (png, quality = 0.92) => Buffer.from(await encoder.evaluate(async ([data, q]) => {
  const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
  const c = new OffscreenCanvas(image.width, image.height); c.getContext('2d').drawImage(image, 0, 0);
  const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality: q })).arrayBuffer());
  let s = ''; for (let k = 0; k < bytes.length; k += 8192) s += String.fromCharCode(...bytes.subarray(k, k + 8192));
  return btoa(s);
}, [png.toString('base64'), quality]), 'base64');

const explained = new Set(), seen = new Map(), layout = {};
async function shoot(figure) {
  const scene = scenes[figure.id];
  if (!scene) { problems.push(`${figure.id}: no scene in tools/docs.mjs`); return; }
  const context = await browser.newContext({ viewport: { width: 1440, height: scene.height }, deviceScaleFactor: 2 }), p = await context.newPage();
  p.setDefaultTimeout(8000);
  await p.goto(`${base}#${scene.hash ?? figure.open ?? ''}`);
  await p.waitForFunction(() => document.querySelector('main')?.getAttribute('aria-busy') === 'false' && document.querySelector('.power, .batch-bar'));
  await scene.go?.(p);
  await p.mouse.move(0, 0); await p.waitForTimeout(600);

  const boxes = [];
  for (const [k, spot] of figure.spots.entries()) {
    const parts = [];
    for (const at of [spot.at].flat()) {
      const b = await p.locator(at).first().boundingBox({ timeout: 1500 }).catch(() => null);
      if (b) parts.push(b); else problems.push(`${figure.id} ${k + 1} "${spot.name}": nothing on screen matches ${at}`);
    }
    const b = parts.length ? union(parts) : { x: 0, y: 0, width: 0, height: 0 };
    // Room around text rows and small handles, so the outline does not touch them.
    const dx = b.width < 24 ? 6 : b.height < 70 && b.x > 8 ? 5 : 0, dy = b.height < 24 ? 5 : 0;
    boxes.push({ x: b.x - dx, y: b.y - dy, width: b.width + 2 * dx, height: b.height + 2 * dy });
  }

  let clip = { x: 0, y: 0, width: 1440, height: scene.height };
  if (scene.keep) {
    const kept = [];
    for (const s of scene.keep) for (const l of await p.locator(s).all()) { const b = await l.boundingBox(); if (b?.height) kept.push(b); }
    const u = union(kept), pad = scene.pad ?? 0, x = Math.max(0, u.x - pad), y = Math.max(0, u.y - pad);
    clip = { x, y, width: Math.min(scene.right ?? 1440, u.x + u.width + pad) - x, height: Math.min(scene.height, u.y + u.height + pad) - y };
  }

  // Which controls are on this picture, and does an explanation belong to each?
  const controls = await p.evaluate((c) => [...document.querySelectorAll('button, a, input, select, summary, [role=slider], .readings tr, .columns tbody tr, .chart, .wave-panel')].flatMap((e) => {
    const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    if (!r.width || !r.height || x < c.x || y < c.y || x > c.x + c.width || y > c.y + c.height) return [];
    const row = e.closest('.property, .toggle'), box = row ? row.getBoundingClientRect() : r;
    const place = e.closest('aside, header, article')?.getAttribute('aria-label') ?? '';
    const name = (e.matches('.chart, .wave-panel') ? e.querySelector('.chart-title, .wave-head span')?.textContent.split(/[,$]/)[0] : e.closest('.handle') ? 'fit or skew handle' : row ? row.querySelector('label, span').firstChild.textContent : e.matches('.check > summary') ? 'one data check' : e.matches('.passed > summary') ? 'checks passed' : e.matches('tr') ? e.querySelector('th, td').textContent : e.getAttribute('aria-label') ?? e.textContent) ?? '';
    return [{ key: `${place}: ${name.trim().slice(0, 48)}`, box: { x: box.x, y: box.y, width: box.width, height: box.height } }];
  }), clip);
  for (const c of controls) {
    const x = c.box.x + c.box.width / 2, y = c.box.y + c.box.height / 2;
    seen.set(c.key, figure.id);
    // A spot explains a control if it holds the control and is not a whole panel or view.
    if (boxes.some((b, k) => !(figure.id === 'window' && /^(Parameters|Charts)$/.test(figure.spots[k].name)) && x >= b.x - 1 && x <= b.x + b.width + 1 && y >= b.y - 1 && y <= b.y + b.height + 1)) explained.add(c.key);
  }

  const r3 = (x) => +x.toFixed(4);
  layout[figure.id] = { width: Math.round(clip.width), height: Math.round(clip.height), spots: boxes.map((b) => [(b.x - clip.x) / clip.width, (b.y - clip.y) / clip.height, b.width / clip.width, b.height / clip.height].map(r3)) };
  const clean = await p.screenshot({ clip });
  await p.evaluate(({ boxes: all, edge }) => {
    const layer = document.body.appendChild(document.createElement('div'));
    layer.style.cssText = 'position:fixed;inset:0;z-index:99;pointer-events:none;font:600 11px/17px "IBM Plex Sans"';
    const add = (css, text = '') => { const e = layer.appendChild(document.createElement('div')); e.style.cssText = `position:absolute;${css}`; e.textContent = text; };
    for (const b of all) add(`left:${b.x}px;top:${b.y}px;width:${b.width}px;height:${b.height}px;border:1.2px solid #1f4e7988;border-radius:3px`);
    // Badges go on top, on the left border of their box: halfway down a row, at the top of a panel.
    // Where another box ends close by on the left, the badge moves up to the corner.
    const crowded = (b) => all.some((o) => o !== b && o.x < b.x && o.x + o.width > b.x - 14 && o.x + o.width < b.x + 26 && o.y < b.y + b.height && o.y + o.height > b.y && o.height < 70);
    all.forEach((b, k) => add(`left:${Math.max(b.x - (b.height < 70 ? 13 : 17), edge + 1)}px;top:${crowded(b) ? b.y - 10 : b.height < 70 ? b.y + b.height / 2 - 8.5 : b.y + 5}px;width:17px;height:17px;border-radius:9px;background:#1f4e79;color:#fff;text-align:center`, k + 1));
  }, { boxes, edge: clip.x });
  const numbered = await p.screenshot({ clip });
  writeFileSync(`${out}${figure.id}.webp`, await webp(clean)); writeFileSync(`${out}${figure.id}-numbered.webp`, await webp(numbered));
  await context.close();
}

/** Join still WebP frames into one looping animation (WebP container: VP8X, ANIM, then one ANMF per frame). */
function animate(frames, width, height, ms) {
  const u24 = (x) => Buffer.from([x & 255, (x >> 8) & 255, (x >> 16) & 255]), u32 = (x) => { const b = Buffer.alloc(4); b.writeUInt32LE(x); return b; };
  const chunk = (id, data) => Buffer.concat([Buffer.from(id), u32(data.length), data, Buffer.alloc(data.length % 2)]);
  const body = Buffer.concat([
    Buffer.from('WEBP'), chunk('VP8X', Buffer.concat([Buffer.from([2, 0, 0, 0]), u24(width - 1), u24(height - 1)])), chunk('ANIM', Buffer.from([255, 255, 255, 255, 0, 0])),
    ...frames.map((f) => { // keep the image data of each still, which starts after the 12-byte file header
      let at = 12, image = null;
      while (at < f.length) { const n = f.readUInt32LE(at + 4), end = at + 8 + n + (n % 2); if (/^VP8[ L]$/.test(f.toString('latin1', at, at + 4))) image = f.subarray(at, end); at = end; }
      return chunk('ANMF', Buffer.concat([u24(0), u24(0), u24(width - 1), u24(height - 1), u24(ms), Buffer.from([2]), image]));
    }),
  ]);
  return Buffer.concat([Buffer.from('RIFF'), u32(body.length), body]);
}
async function demo() {
  const p = await browser.newPage({ viewport: { width: 1440, height: 740 } });
  await p.goto(`${base}#view=skew&sample=capacitive`); await p.locator('.power').first().waitFor(); await p.waitForTimeout(500);
  const slider = p.locator(`${LEFT} input[type=range]`), frames = [], N = 32;
  for (let k = 0; k < N; k++) {
    await slider.fill(String(Math.round(120 * Math.sin((2 * Math.PI * k) / N) * 2) / 2)); await p.waitForTimeout(90);
    frames.push(await webp(await p.screenshot(), 0.75));
  }
  writeFileSync(`${out}skew-demo.webp`, animate(frames, 1440, 740, 110));
  await p.close();
}

const guard = (job, name) => job.catch((e) => problems.push(`${name}: ${e.message.split('\n')[0]}`));
// Five at a time: each picture has its own browser context.
const jobs = [() => guard(demo(), 'demo'), ...figures.map((f) => () => guard(shoot(f), f.id))];
await Promise.all(Array.from({ length: 5 }, async () => { for (let job = jobs.shift(); job; job = jobs.shift()) await job(); }));
for (const [key, where] of seen) if (!explained.has(key)) problems.push(`not explained: ${key} (in ${where})`);
writeFileSync(`${out}layout.json`, `${JSON.stringify(Object.fromEntries(figures.map((f) => [f.id, layout[f.id]])), null, 1)}\n`);
writeFileSync(`${root}docs/README.md`, markdown(layout));
await browser.close(); await server.close();
console.log(problems.length ? problems.join('\n') : `${figures.length} pictures, ${figures.reduce((n, f) => n + f.spots.length, 0)} explained parts, ${seen.size} controls and readings on screen, all covered`);
process.exit(problems.length ? 1 : 0);
