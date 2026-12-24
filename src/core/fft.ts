/** In-place radix-2 complex FFT. Length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if (n & (n - 1)) throw new Error('FFT length must be a power of two');
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const r = re[i]; re[i] = re[j]; re[j] = r;
      const m = im[i]; im[i] = im[j]; im[j] = m;
    }
  }
  const cos = new Float64Array(n >> 1), sin = new Float64Array(n >> 1);
  for (let k = 0; k < n >> 1; k++) {
    cos[k] = Math.cos((2 * Math.PI * k) / n);
    sin[k] = -Math.sin((2 * Math.PI * k) / n);
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, step = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0, w = 0; k < half; k++, w += step) {
        const a = i + k, b = a + half;
        const xr = re[b] * cos[w] - im[b] * sin[w];
        const xi = re[b] * sin[w] + im[b] * cos[w];
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
}

/** Mean of x over m equal bins spanning fractional sample indices [a, b]. */
export function resampleMean(x: Float64Array, a: number, b: number, m: number): Float64Array {
  const cum = new Float64Array(x.length);
  for (let i = 1; i < x.length; i++) cum[i] = cum[i - 1] + 0.5 * (x[i] + x[i - 1]);
  const at = (p: number) => {
    const i = Math.min(x.length - 2, Math.max(0, Math.floor(p))), f = p - i;
    return cum[i] + f * (x[i] + 0.5 * f * (x[i + 1] - x[i]));
  };
  const out = new Float64Array(m), w = (b - a) / m;
  let prev = at(a);
  for (let k = 0; k < m; k++) {
    const next = at(a + (k + 1) * w);
    out[k] = (next - prev) / w;
    prev = next;
  }
  return out;
}

/**
 * Fundamental frequency (Hz): Hann-windowed FFT peak with parabolic
 * interpolation of the log magnitude. If a sub-multiple of the peak carries at
 * least 25 % of its amplitude it is taken as the fundamental. Pulse trains get a
 * further check in the time domain.
 */
export function detectFrequency(x: Float64Array, dt: number): number {
  const n = Math.min(65536, 2 ** Math.floor(Math.log2(x.length)));
  const y = x.length > n ? resampleMean(x, 0, x.length - 1, n) : x.slice(0, n);
  const step = ((x.length > n ? (x.length - 1) / n : 1)) * dt;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += y[i] / n;
  const size = n * 2; // zero-padding narrows the interpolation error
  const re = new Float64Array(size), im = new Float64Array(size);
  for (let i = 0; i < n; i++) re[i] = (y[i] - mean) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  fft(re, im);
  const mag = new Float64Array(n);
  let peak = 1;
  for (let k = 1; k < n; k++) {
    mag[k] = Math.hypot(re[k], im[k]);
    if (mag[k] > mag[peak]) peak = k;
  }
  if (!(mag[peak] > 0)) return NaN;
  const refine = (k: number) => {
    if (k < 2 || k > n - 2) return k;
    const a = Math.log(mag[k - 1] + 1e-300), b = Math.log(mag[k] + 1e-300), c = Math.log(mag[k + 1] + 1e-300);
    const d = a - 2 * b + c;
    return d === 0 ? k : k + (0.5 * (a - c)) / d;
  };
  for (let h = 5; h >= 2; h--) {
    const centre = refine(peak) / h;
    if (centre < 6) continue;
    let best = Math.round(centre);
    for (let k = best - 2; k <= best + 2; k++) if (mag[k] > mag[best]) best = k;
    const local = mag[best] >= mag[best - 1] && mag[best] >= mag[best + 1];
    if (local && mag[best] > 0.25 * mag[peak]) return repetition(y, size / refine(best)) / step;
  }
  return repetition(y, size / refine(peak)) / step;
}

/**
 * Repetition rate (cycles per sample) given the period of a strong spectral line.
 * In a train of short pulses the strongest line can be a high harmonic. The record then
 * repeats much better after several of its periods than after one.
 */
function repetition(y: Float64Array, period: number): number {
  const n = y.length, kMax = Math.floor(n / 2 / period);
  if (kMax < 2) return 1 / period;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += y[i] / n;
  const re = new Float64Array(2 * n), im = new Float64Array(2 * n), energy = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { re[i] = y[i] - mean; energy[i + 1] = energy[i] + re[i] * re[i]; }
  fft(re, im);
  for (let k = 0; k < 2 * n; k++) { re[k] = (re[k] * re[k] + im[k] * im[k]) / (2 * n); im[k] = 0; }
  fft(re, im);
  /** Correlation coefficient between the record and itself delayed by L samples. */
  const similar = (L: number) => re[L] / Math.sqrt(energy[n - L] * (energy[n] - energy[L]) || Infinity);
  const near = (k: number) => {
    let best = Math.max(1, Math.ceil((k - 0.125) * period));
    for (let L = best; L <= Math.min(n - 2, (k + 0.125) * period); L++) if (similar(L) > similar(best)) best = L;
    return { lag: best, r: similar(best) };
  };
  const found = Array.from({ length: kMax }, (_, k) => near(k + 1)), top = Math.max(...found.map((c) => c.r));
  if (top < 0.5 || found[0].r > 0.8 * top) return 1 / period;
  const { lag } = found.find((c) => c.r >= 0.9 * top)!;
  const a = similar(lag - 1), b = similar(lag), c = similar(lag + 1), d = a - 2 * b + c;
  return 1 / (lag + (d < 0 ? (0.5 * (a - c)) / d : 0));
}

export interface Spectrum {
  /** Harmonic order 1..H. */
  order: number[];
  /** Peak amplitudes at each harmonic. */
  v: number[];
  i: number[];
}

/** Harmonic amplitudes of two signals from one FFT of the exact integer-cycle window. */
export function harmonicSpectrum(
  v: Float64Array, x: Float64Array, a: number, b: number, cycles: number, maxOrder = 40,
): Spectrum {
  const m = 2 ** Math.min(17, Math.max(8, Math.ceil(Math.log2(b - a))));
  const re = resampleMean(v, a, b, m), im = resampleMean(x, a, b, m);
  fft(re, im);
  const out: Spectrum = { order: [], v: [], i: [] };
  for (let h = 1; h <= maxOrder && h * cycles < m / 2; h++) {
    // Separate the transforms of the two real signals packed as v + j x.
    const k = h * cycles, j = m - k;
    out.order.push(h);
    out.v.push(Math.hypot(re[k] + re[j], im[k] - im[j]) / m);
    out.i.push(Math.hypot(im[k] + im[j], re[j] - re[k]) / m);
  }
  return out;
}
