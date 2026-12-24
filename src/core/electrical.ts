import { detectFrequency } from './fft';

/** Linear interpolation at a fractional sample index. */
export function sampleAt(x: Float64Array, p: number): number {
  const i = Math.min(x.length - 2, Math.max(0, Math.floor(p)));
  return x[i] + (p - i) * (x[i + 1] - x[i]);
}

/** Trapezoidal integral of x*y over fractional indices [a, b], in units of samples. */
export function integrateProduct(x: Float64Array, y: Float64Array, a: number, b: number): number {
  const first = Math.ceil(a), last = Math.floor(b);
  const pa = sampleAt(x, a) * sampleAt(y, a), pb = sampleAt(x, b) * sampleAt(y, b);
  if (first > last) return 0.5 * (pa + pb) * (b - a);
  let sum = 0;
  for (let n = first; n <= last; n++) sum += x[n] * y[n];
  sum -= 0.5 * (x[first] * y[first] + x[last] * y[last]);
  return sum + 0.5 * (pa + x[first] * y[first]) * (first - a) + 0.5 * (pb + x[last] * y[last]) * (b - last);
}

/** Trapezoidal integral of x over fractional indices [a, b], in units of samples. */
export function integrate(x: Float64Array, a: number, b: number): number {
  const first = Math.ceil(a), last = Math.floor(b);
  const pa = sampleAt(x, a), pb = sampleAt(x, b);
  if (first > last) return 0.5 * (pa + pb) * (b - a);
  let sum = 0;
  for (let n = first; n <= last; n++) sum += x[n];
  sum -= 0.5 * (x[first] + x[last]);
  return sum + 0.5 * (pa + x[first]) * (first - a) + 0.5 * (pb + x[last]) * (b - last);
}

/** Path integral of V dQ over fractional indices [a, b] (exact for piecewise-linear signals). */
export function integrateVdQ(v: Float64Array, q: Float64Array, a: number, b: number): number {
  let pv = sampleAt(v, a), pq = sampleAt(q, a), sum = 0;
  const last = Math.floor(b);
  for (let n = Math.ceil(a); n <= last; n++) {
    sum += 0.5 * (v[n] + pv) * (q[n] - pq);
    pv = v[n]; pq = q[n];
  }
  return sum + 0.5 * (sampleAt(v, b) + pv) * (sampleAt(q, b) - pq);
}

/** Zero-phase moving average, two passes. The window shrinks symmetrically at the ends. */
export function smooth(x: Float64Array, width: number): Float64Array {
  const half = Math.floor(width / 2);
  if (half < 1) return x.slice();
  let src = x;
  for (let pass = 0; pass < 2; pass++) {
    const n = src.length, cum = new Float64Array(n + 1), out = new Float64Array(n);
    for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + src[i];
    for (let i = 0; i < n; i++) {
      const h = Math.min(half, i, n - 1 - i);
      out[i] = (cum[i + h + 1] - cum[i - h]) / (2 * h + 1);
    }
    src = out;
  }
  return src;
}

/** Central-difference derivative of the smoothed signal. */
export function derivative(x: Float64Array, dt: number, smoothSamples: number): Float64Array {
  const y = smooth(x, smoothSamples), n = y.length, out = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) out[i] = (y[i + 1] - y[i - 1]) / (2 * dt);
  out[0] = (y[1] - y[0]) / dt;
  out[n - 1] = (y[n - 1] - y[n - 2]) / dt;
  return out;
}

/** Residual of the best offset sine of angular frequency w (rad per sample) through x. */
function sineResidual(x: Float64Array, w: number): number {
  const n = x.length, m = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  let xx = 0;
  for (let k = 0; k < n; k++) {
    const b = [1, Math.cos(w * (k - n / 2)), Math.sin(w * (k - n / 2))];
    for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) m[i][j] += b[i] * b[j]; m[i][3] += b[i] * x[k]; }
    xx += x[k] * x[k];
  }
  // The explained sum of squares appears while eliminating the symmetric normal equations.
  let explained = 0;
  for (let i = 0; i < 3; i++) {
    explained += (m[i][3] * m[i][3]) / m[i][i];
    for (let r = i + 1; r < 3; r++) { const f = m[r][i] / m[i][i]; for (let c = i; c < 4; c++) m[r][c] -= f * m[i][c]; }
  }
  return xx - explained;
}

/** Frequency of a record too short for an FFT: least-squares sine within +-35 % of the guess. */
export function refineShortRecord(v: Float64Array, dt: number, guess: number): number {
  const step = Math.max(1, Math.floor(v.length / 1000)), x = v.filter((_, k) => k % step === 0);
  const cost = (f: number) => sineResidual(x, 2 * Math.PI * f * dt * step);
  const grid = Array.from({ length: 71 }, (_, k) => guess * (0.65 + 0.01 * k));
  const at = grid.map(cost), best = Math.min(69, Math.max(1, at.indexOf(Math.min(...at))));
  let a = grid[best - 1], b = grid[best + 1];
  const g = (Math.sqrt(5) - 1) / 2;
  for (let k = 0; k < 40; k++) {
    const c = b - g * (b - a), d = a + g * (b - a);
    if (cost(c) < cost(d)) b = d; else a = c;
  }
  return (a + b) / 2;
}

export interface Cycles {
  /** Fractional sample indices of cycle boundaries; cycle k spans bounds[k]..bounds[k+1]. */
  bounds: number[];
  frequency: number;
  /** AC phase (deg) at each boundary: 0 for upward and 180 for downward zero crossings of V less its mean. */
  phase0: number;
  notes: string[];
}

function crossings(y: Float64Array, sign: 1 | -1): number[] {
  let ms = 0;
  for (let i = 0; i < y.length; i++) ms += (y[i] * y[i]) / y.length;
  const arm = -0.35 * Math.sqrt(ms), out: number[] = [];
  let armed = false;
  for (let i = 1; i < y.length; i++) {
    const a = sign * y[i - 1], b = sign * y[i];
    if (b < arm) armed = true;
    else if (armed && a < 0 && b >= 0) {
      out.push(i - 1 + a / (a - b));
      armed = false;
    }
  }
  return out;
}

/** Split V(t) into exact periods using zero crossings of the low-passed waveform. */
export function findCycles(v: Float64Array, dt: number, hint: number | null): Cycles {
  const n = v.length, notes: string[] = [];
  let f0 = hint ?? detectFrequency(v, dt);
  if (!Number.isFinite(f0) || f0 <= 0) throw new Error('The voltage channel is constant: no fundamental frequency can be found.');
  let period = 1 / (f0 * dt);
  let mean = 0;
  for (let i = 0; i < n; i++) mean += v[i] / n;
  const low = smooth(v, period / 40);
  let best: number[] = [], useUp = true, spanOk = false;
  // The mean of a record with a fractional cycle is biased, which moves the crossings off zero.
  // Later passes therefore take the mean over the whole cycles found by the pass before.
  for (let pass = 0; pass < 3; pass++) {
    const y = low.map((s) => s - mean), up = crossings(y, 1), down = crossings(y, -1);
    const next = up.length >= down.length ? up : down;
    const ok = next.length >= 2 && next.slice(1).every((b, k) => Math.abs((b - next[k]) / period - 1) < 0.2);
    if (pass && !ok) break;
    best = next; useUp = next === up; spanOk = ok;
    if (!ok) break;
    const a = best[0], b = best[best.length - 1];
    mean = integrate(v, a, b) / (b - a);
  }
  if (spanOk) {
    const f = (best.length - 1) / ((best[best.length - 1] - best[0]) * dt);
    return { bounds: best, frequency: f, phase0: useUp ? 0 : 180, notes };
  }
  const few = best.length < 2;
  if (few && hint === null) {
    f0 = refineShortRecord(v, dt, f0);
    period = 1 / (f0 * dt);
  }
  const count = Math.floor((n - 1) / period + 1e-6);
  if (count < 1) throw new Error('The record contains less than one period. Use the "Full record" window for single pulses.');
  notes.push(few
    ? 'The record is too short to time whole periods from zero crossings, so the period comes from a sine fit. Record at least three periods for a reliable power. For a single pulse, set the window to Full record under Advanced.'
    : `Zero crossings are irregular, as in pulsed records, so cycles were cut at a constant ${+(1e3 / f0).toPrecision(4)} ms. Check that this is the repetition period.`);
  const start = best.length && best[0] + count * period <= n - 1 ? best[0] : 0;
  const bounds = Array.from({ length: count + 1 }, (_, k) => Math.min(n - 1, start + k * period));
  // These cycles need not start at a zero crossing, so the phase comes from the fundamental of V.
  const [re, im] = fundamental(v.map((s) => s - mean), bounds[0], bounds[1]);
  return { bounds, frequency: f0, phase0: ((Math.atan2(re, -im) * 180) / Math.PI + 360) % 360, notes };
}

export interface CycleStats {
  mean: number;
  std: number;
  values: number[];
}

export function stats(values: number[]): CycleStats {
  const n = values.length;
  const mean = values.reduce((s, x) => s + x, 0) / n;
  const std = n > 1 ? Math.sqrt(values.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1)) : NaN;
  return { mean, std, values };
}

/** Correlation of x with exp(-j theta) over one cycle: returns [re, im], peak-amplitude scaling. */
export function fundamental(x: Float64Array, a: number, b: number): [number, number] {
  const T = b - a, w = (2 * Math.PI) / T, first = Math.ceil(a), last = Math.floor(b);
  const cr = Math.cos(w), sr = Math.sin(w);
  let c = Math.cos(w * (first - a)), s = Math.sin(w * (first - a)), re = 0, im = 0;
  for (let n = first; n <= last; n++) {
    // Trapezoid weights for fractional ends; interior weight is 1.
    let weight = 1;
    if (n === first) weight = 0.5 + (first - a);
    if (n === last) weight = 0.5 + (b - last);
    re += weight * x[n] * c;
    im -= weight * x[n] * s;
    const nc = c * cr - s * sr;
    s = s * cr + c * sr;
    c = nc;
  }
  return [(2 * re) / T, (2 * im) / T];
}

export function wrapDeg(a: number): number {
  return a - 360 * Math.round(a / 360);
}
