/**
 * One scientific chart, in display units. The same description drives the screen and the export.
 * Titles, axis labels and legends may hold LaTeX between dollar signs.
 */
export interface PlotSeries {
  kind: 'line' | 'dots' | 'bars' | 'errorbars';
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  /** Half-lengths for error bars. */
  err?: ArrayLike<number>;
  color: string;
  width?: number;
  dash?: string;
  radius?: number;
  opacity?: number;
  /** Legend entry; omit to leave the series out of the legend. */
  label?: string;
}
export interface RefLine { at: number; color: string; dash?: string; label?: string; width?: number }
export interface PlotSpec {
  id: string;
  title: string;
  xLabel: string;
  yLabel: string;
  xRange?: [number, number];
  yRange?: [number, number];
  xTicks?: number[];
  yLog?: boolean;
  series: PlotSeries[];
  vLines?: RefLine[];
  hLines?: RefLine[];
}

const INK = '#1d242b', FRAME = '#8794a0', RULE = '#d9dee2', GRID = '#eff1f3';
const SANS = "'IBM Plex Sans', 'Helvetica Neue', Arial, sans-serif", SERIF = "'STIX Two Text', 'Times New Roman', Times, serif";

const escapeXml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const GREEK: Record<string, string> = { Delta: 'Δ', varphi: 'φ', phi: 'φ', mu: 'μ', sigma: 'σ', zeta: 'ζ', degree: '°', cdot: '·', times: '×', pm: '\u2009±\u2009', langle: '⟨', rangle: '⟩', circ: '°' };

/** Set the small LaTeX subset used in labels as SVG text: symbols, \\mathrm, sub- and superscripts. */
function texSpans(tex: string): string {
  const tokens = tex.match(/\\[a-zA-Z]+|\\.|[_^{}]|\s+|[^\\]/g) ?? [], out: string[] = [];
  let at = 0, back = 0;
  const put = (text: string, italic: boolean, shift: number) => {
    const move = back + shift;
    out.push(`<tspan font-family="${SERIF}"${italic ? ' font-style="italic"' : ''}${shift ? ' font-size="75%"' : ''}${move ? ` dy="${move}"` : ''}>${escapeXml(text)}</tspan>`);
    back = -shift;
  };
  const atom = (shift: number, upright: boolean): void => {
    const t = tokens[at++];
    if (t === undefined || /^\s+$/.test(t)) return;
    if (t === '{') { while (at < tokens.length && tokens[at] !== '}') atom(shift, upright); at++; return; }
    if (t === '_') return atom(3.5, upright);
    if (t === '^') return atom(-4.5, upright);
    if (t === '\\mathrm' || t === '\\text') return atom(shift, true);
    if (t.length > 1 && t[0] === '\\') { put(/[a-zA-Z]/.test(t[1]) ? GREEK[t.slice(1)] ?? t.slice(1) : t === '\\,' ? '\u2009' : '\u00a0', false, shift); return; }
    put(t === '-' ? '−' : t === '=' ? '\u2009=\u2009' : t, !upright && /[a-zA-Z]/.test(t), shift);
  };
  while (at < tokens.length) atom(0, false);
  if (back) out.push(`<tspan dy="${back}">\u200b</tspan>`);
  return out.join('');
}

const richText = (s: string) => s.split('$').map((t, k) => (k % 2 ? texSpans(t) : escapeXml(t))).join('');
/** Rough printed length of a label in characters. */
const textLength = (s: string) => s.replace(/\\(mathrm|text)|[${}_^]|\\[,;]/g, '').replace(/\\[a-zA-Z]+/g, 'x').length;

/** Round tick positions covering [lo, hi]. */
export function ticks(lo: number, hi: number, target: number): number[] {
  const raw = (hi - lo) / Math.max(1, target), mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw * 0.999)!;
  const out: number[] = [];
  for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + step * 1e-9; k++) out.push(k * step + 0); // + 0 turns -0 into 0
  return out;
}

export function tickLabel(x: number, step: number): string {
  if (x === 0 || Math.abs(x) < step * 1e-6) return '0';
  const digits = Math.max(0, Math.min(8, -Math.floor(Math.log10(step) + 1e-9)));
  const s = Math.abs(x) >= 1e6 || step < 1e-6 ? x.toExponential(1) : x.toFixed(digits);
  return s.replace('-', '−');
}

/** Data range of a chart with 5 % margins. */
export function autoRange(spec: PlotSpec): { x: [number, number]; y: [number, number] } {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const s of spec.series) for (let k = 0; k < s.x.length; k++) {
    const y = s.y[k], e = s.err?.[k] ?? 0;
    if (!Number.isFinite(y) || (spec.yLog && y <= 0)) continue;
    x0 = Math.min(x0, s.x[k]); x1 = Math.max(x1, s.x[k]);
    y0 = Math.min(y0, y - e); y1 = Math.max(y1, y + e);
    if (s.kind === 'bars' && !spec.yLog) y0 = Math.min(y0, 0);
  }
  if (!Number.isFinite(x0)) return { x: spec.xRange ?? [0, 1], y: spec.yRange ?? [0, 1] };
  const pad = (a: number, b: number): [number, number] => {
    const m = b > a ? 0.05 * (b - a) : Math.abs(a) * 0.1 || 1;
    return [a - m, b + m];
  };
  if (spec.yLog) return { x: spec.xRange ?? pad(x0, x1), y: spec.yRange ?? [10 ** Math.floor(Math.log10(y0)), 10 ** Math.ceil(Math.log10(y1))] };
  const y = pad(y0, y1);
  if (y0 === 0 && spec.series.some((s) => s.kind === 'bars')) y[0] = 0;
  return { x: spec.xRange ?? pad(x0, x1), y: spec.yRange ?? y };
}

export interface Frame {
  left: number; top: number; width: number; height: number;
  xr: [number, number]; yr: [number, number];
  px(x: number): number; py(y: number): number;
  ix(p: number): number; iy(p: number): number;
}

export const MARGIN = { left: 66, right: 20, top: 34, bottom: 44 };

export function frame(spec: PlotSpec, w: number, h: number, offsetY = 0): Frame {
  const { x: xr, y: yr } = autoRange(spec);
  const left = MARGIN.left, top = offsetY + MARGIN.top, width = Math.max(10, w - left - MARGIN.right), height = Math.max(10, h - MARGIN.top - MARGIN.bottom);
  const f = spec.yLog ? Math.log10 : (y: number) => y, a = f(yr[0]), b = f(yr[1]);
  return {
    left, top, width, height, xr, yr,
    px: (x) => left + ((x - xr[0]) / (xr[1] - xr[0])) * width,
    py: (y) => top + height - ((f(y) - a) / (b - a)) * height,
    ix: (p) => xr[0] + ((p - left) / width) * (xr[1] - xr[0]),
    iy: (p) => { const v = a + ((top + height - p) / height) * (b - a); return spec.yLog ? 10 ** v : v; },
  };
}

const r2 = (x: number) => (Math.round(x * 100) / 100).toString();

function panel(spec: PlotSpec, w: number, h: number, offsetY: number, uid: string, labelled: boolean): string {
  const f = frame(spec, w, h, offsetY), out: string[] = [];
  const right = f.left + f.width, bottom = f.top + f.height;
  const xt = (spec.xTicks ?? ticks(f.xr[0], f.xr[1], f.width / 90)).filter((t) => t >= f.xr[0] && t <= f.xr[1]);
  const yt = spec.yLog
    ? Array.from({ length: 24 }, (_, k) => 10 ** (Math.ceil(Math.log10(f.yr[0]) - 1e-9) + k)).filter((t) => t <= f.yr[1] * 1.001)
    : ticks(f.yr[0], f.yr[1], f.height / 42);
  const xs = xt.length > 1 ? Math.abs(xt[1] - xt[0]) : 1, ys = yt.length > 1 ? yt[1] - yt[0] : 1;
  out.push(`<clipPath id="${uid}"><rect x="${f.left}" y="${f.top}" width="${f.width}" height="${f.height}"/></clipPath>`);
  out.push(`<path d="${xt.map((t) => `M${r2(f.px(t))} ${f.top}V${bottom}`).join('')}${yt.map((t) => `M${f.left} ${r2(f.py(t))}H${right}`).join('')}" stroke="${GRID}" fill="none"/>`);
  out.push(`<g clip-path="url(#${uid})">`);
  if (!spec.yLog && f.yr[0] < 0 && f.yr[1] > 0) out.push(`<path d="M${f.left} ${r2(f.py(0))}H${right}" stroke="${RULE}"/>`);
  for (const s of spec.series) {
    const paint = `${s.opacity !== undefined ? ` opacity="${s.opacity}"` : ''}`;
    if (s.kind === 'line') {
      let d = '', pen = false;
      for (let k = 0; k < s.x.length; k++) {
        const y = s.y[k];
        if (!Number.isFinite(y) || (spec.yLog && y <= 0)) { pen = false; continue; }
        d += `${pen ? 'L' : 'M'}${r2(f.px(s.x[k]))} ${r2(f.py(y))}`;
        pen = true;
      }
      out.push(`<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width ?? 1.5}" stroke-linejoin="round"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''}${paint}/>`);
    } else if (s.kind === 'dots') {
      out.push(`<g fill="${s.color}"${paint}>`);
      for (let k = 0; k < s.x.length; k++) if (Number.isFinite(s.y[k])) out.push(`<circle cx="${r2(f.px(s.x[k]))}" cy="${r2(f.py(s.y[k]))}" r="${s.radius ?? 3}"/>`);
      out.push('</g>');
    } else if (s.kind === 'errorbars') {
      let d = '';
      for (let k = 0; k < s.x.length; k++) {
        const x = r2(f.px(s.x[k])), a = r2(f.py(s.y[k] - s.err![k])), b = r2(f.py(s.y[k] + s.err![k]));
        d += `M${x} ${a}V${b}M${+x - 3} ${a}h6M${+x - 3} ${b}h6`;
      }
      out.push(`<path d="${d}" stroke="${s.color}" fill="none"/>`);
    } else {
      const gap = s.width ?? (s.x.length > 1 ? Math.abs(s.x[1] - s.x[0]) : 1), base = spec.yLog ? bottom : f.py(0);
      for (let k = 0; k < s.x.length; k++) {
        if (!(s.y[k] !== 0) || (spec.yLog && !(s.y[k] > 0))) continue;
        const a = f.px(s.x[k] - gap / 2) + 0.5, b = f.px(s.x[k] + gap / 2) - 0.5, y = f.py(s.y[k]);
        out.push(`<rect x="${r2(a)}" y="${r2(Math.min(y, base))}" width="${r2(Math.max(0.75, b - a))}" height="${r2(Math.abs(base - y))}" fill="${s.color}"${paint}/>`);
      }
    }
  }
  const labels: string[] = [];
  for (const l of spec.vLines ?? []) {
    if (l.at < f.xr[0] || l.at > f.xr[1]) continue;
    const x = f.px(l.at);
    out.push(`<path d="M${r2(x)} ${f.top}V${bottom}" stroke="${l.color}" stroke-width="${l.width ?? 1}"${l.dash ? ` stroke-dasharray="${l.dash}"` : ''}/>`);
    if (l.label) {
      const flip = x > f.left + f.width * 0.7, row = labels.length;
      labels.push(`<text x="${r2(x + (flip ? -5 : 5))}" y="${f.top + 14 + 14 * row}" text-anchor="${flip ? 'end' : 'start'}" font-size="12" fill="${INK}" stroke="#fff" stroke-width="3" paint-order="stroke">${richText(l.label)}</text>`);
    }
  }
  for (const l of spec.hLines ?? []) {
    if (l.at < f.yr[0] || l.at > f.yr[1]) continue;
    out.push(`<path d="M${f.left} ${r2(f.py(l.at))}H${right}" stroke="${l.color}" stroke-width="${l.width ?? 1}"${l.dash ? ` stroke-dasharray="${l.dash}"` : ''}/>`);
    if (l.label) labels.push(`<text x="${right - 5}" y="${r2(f.py(l.at) - 4)}" text-anchor="end" font-size="12" fill="${INK}" stroke="#fff" stroke-width="3" paint-order="stroke">${richText(l.label)}</text>`);
  }
  out.push(...labels, '</g>');
  out.push(`<rect x="${f.left + 0.5}" y="${f.top + 0.5}" width="${f.width}" height="${f.height}" fill="none" stroke="${FRAME}"/>`);
  out.push(`<path d="${xt.map((t) => `M${r2(f.px(t))} ${bottom}v4`).join('')}${yt.map((t) => `M${f.left} ${r2(f.py(t))}h-4`).join('')}" stroke="${FRAME}" shape-rendering="crispEdges"/>`);
  out.push(`<g font-size="11.5" fill="#37424c">`);
  for (const t of xt) out.push(`<text x="${r2(f.px(t))}" y="${bottom + 16}" text-anchor="middle">${tickLabel(t, xs)}</text>`);
  for (const t of yt) out.push(`<text x="${f.left - 7}" y="${r2(f.py(t) + 3.5)}" text-anchor="end">${spec.yLog ? (t >= 1e-3 && t <= 1e4 ? String(+t.toPrecision(1)) : `1e${Math.round(Math.log10(t))}`.replace('-', '−')) : tickLabel(t, ys)}</text>`);
  out.push('</g>');
  if (!labelled) return out.join('');
  out.push(`<text x="${f.left + f.width / 2}" y="${bottom + 35}" text-anchor="middle" font-size="13" fill="${INK}">${richText(spec.xLabel)}</text>`);
  out.push(`<text transform="translate(14 ${f.top + f.height / 2}) rotate(-90)" text-anchor="middle" font-size="13" fill="${INK}">${richText(spec.yLabel)}</text>`);
  out.push(`<text x="${f.left}" y="${f.top - 11}" font-size="13" fill="${INK}">${richText(spec.title)}</text>`);
  let x = right;
  for (const s of spec.series.filter((q) => q.label).reverse()) {
    x -= textLength(s.label!) * 6.3;
    out.push(`<text x="${r2(x)}" y="${f.top - 11}" font-size="12" fill="${INK}">${richText(s.label!)}</text>`);
    const y = f.top - 15;
    if (s.kind === 'line') out.push(`<path d="M${r2(x - 22)} ${y}h16" stroke="${s.color}" stroke-width="${Math.max(1.5, s.width ?? 1.5)}"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''}/>`);
    else out.push(`<circle cx="${r2(x - 11)}" cy="${y}" r="3.5" fill="${s.color}"/>`);
    x -= 34;
  }
  return out.join('');
}

let counter = 0;

/** Render one chart, or several stacked. On screen the labels are left out and typeset with KaTeX instead. */
export function renderSvg(specs: PlotSpec[], width: number, height: number, labelled = true): string {
  const h = height / specs.length, uid = `c${counter++}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${SANS}">`
    + `<rect width="${width}" height="${height}" fill="#FFFFFF"/>${specs.map((s, k) => panel(s, width, h, k * h, `${uid}-${k}`, labelled)).join('')}</svg>`;
}
