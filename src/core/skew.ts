import type { Mode } from './types';
import { derivative, sampleAt } from './electrical';

/** Four-point (cubic) Lagrange weights for samples at -1, 0, 1, 2 evaluated at f in [0, 1). */
function weights(f: number): [number, number, number, number] {
  return [
    (-f * (f - 1) * (f - 2)) / 6,
    ((f + 1) * (f - 1) * (f - 2)) / 2,
    (-(f + 1) * f * (f - 2)) / 2,
    ((f + 1) * f * (f - 1)) / 6,
  ];
}

/**
 * Extend x by `pad` samples on both sides using values one period away, so a
 * shifted record stays defined at its ends. The mean step over one period is
 * added so that a drifting charge signal remains continuous.
 */
export function padPeriodic(x: Float64Array, pad: number, period: number): Float64Array {
  const n = x.length, out = new Float64Array(n + 2 * pad);
  out.set(x, pad);
  const p = Math.min(period, n - 1);
  const stepLo = sampleAt(x, p) - x[0], stepHi = x[n - 1] - sampleAt(x, n - 1 - p);
  for (let k = 1; k <= pad; k++) {
    out[pad - k] = sampleAt(x, Math.min(n - 1, Math.max(0, p - (k % p)))) - stepLo;
    out[pad + n - 1 + k] = sampleAt(x, Math.min(n - 1, n - 1 - p + (k % p))) + stepHi;
  }
  return out;
}

/** Smoothed derivative with the record continued periodically, so its ends are smoothed as well as its middle. */
export function periodicDerivative(x: Float64Array, dt: number, width: number, period: number): Float64Array {
  const pad = Math.ceil(width) + 2;
  return derivative(padPeriodic(x, pad, period), dt, width).slice(pad, pad + x.length);
}

/** x(t + shift) by fractional-sample cubic interpolation; shift is in samples. */
export function shiftSignal(x: Float64Array, shift: number, period: number): Float64Array {
  if (shift === 0) return x;
  const n = x.length, m = Math.floor(shift), pad = Math.abs(m) + 3;
  const y = padPeriodic(x, pad, period), [w0, w1, w2, w3] = weights(shift - m);
  const out = new Float64Array(n), base = pad + m;
  for (let i = 0; i < n; i++) {
    const j = base + i;
    out[i] = w0 * y[j - 1] + w1 * y[j] + w2 * y[j + 1] + w3 * y[j + 2];
  }
  return out;
}

/** Coefficients c with energy = sum(c[k] * x[start + k]) over fractional indices [a, b]. */
function energyCoefficients(v: Float64Array, a: number, b: number, dt: number, mode: Mode) {
  const start = Math.floor(a), end = Math.min(v.length - 1, Math.ceil(b));
  const c = new Float64Array(end - start + 1);
  const add = (p: number, w: number) => {
    const i = Math.min(end - 1, Math.floor(p)), f = p - i;
    c[i - start] += w * (1 - f);
    c[i + 1 - start] += w * f;
  };
  const segment = (p: number, r: number) => {
    const vp = sampleAt(v, p), vr = sampleAt(v, r);
    if (mode === 'vi') {
      add(p, 0.5 * vp * (r - p) * dt);
      add(r, 0.5 * vr * (r - p) * dt);
    } else {
      const m = 0.5 * (vp + vr);
      add(r, m);
      add(p, -m);
    }
  };
  let prev = a;
  for (let n = Math.floor(a) + 1; n < b; n++) { segment(prev, n); prev = n; }
  segment(prev, b);
  return { c, start };
}

export interface SkewCurve {
  /** Average power (W) at lag nodes; node k is at (first + k*stride) samples. */
  power: Float64Array;
  first: number;
  stride: number;
  dt: number;
}

/**
 * P as a function of channel-2 shift. Power is linear in channel 2, so
 * correlating the energy coefficients with it at integer lags gives P at every
 * lag at once. With stride 1 the cubic interpolation between nodes is
 * algebraically identical to shifting the record itself. Records too large
 * for that use a coarser stride; P is smooth on that scale because V is.
 */
export function buildSkewCurve(
  v: Float64Array, x: Float64Array, a: number, b: number, dt: number, mode: Mode,
  range_s: number, period: number, frequency: number, cycles: number,
): SkewCurve {
  const reach = Math.ceil(range_s / dt);
  // Every integer lag where that is affordable, otherwise at least 120 evenly spaced lags.
  const nodes = Math.max(120, 6e7 / (b - a)), stride = Math.max(1, Math.ceil((2 * reach) / nodes));
  const half = Math.ceil(reach / stride) + 2, first = -half * stride;
  const { c, start } = energyCoefficients(v, a, b, dt, mode);
  const pad = half * stride + 2, y = padPeriodic(x, pad, period);
  const power = new Float64Array(2 * half + 1), scale = frequency / cycles, m = c.length;
  for (let k = 0; k < power.length; k++) {
    const off = pad + start + first + k * stride;
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, i = 0;
    for (; i + 3 < m; i += 4) {
      s0 += c[i] * y[off + i];
      s1 += c[i + 1] * y[off + i + 1];
      s2 += c[i + 2] * y[off + i + 2];
      s3 += c[i + 3] * y[off + i + 3];
    }
    for (; i < m; i++) s0 += c[i] * y[off + i];
    power[k] = (s0 + s1 + s2 + s3) * scale;
  }
  return { power, first, stride, dt };
}

/** Power (W) at an arbitrary skew in seconds. */
export function powerAt(curve: SkewCurve, skew_s: number): number {
  const p = (skew_s / curve.dt - curve.first) / curve.stride;
  const i = Math.min(curve.power.length - 3, Math.max(1, Math.floor(p)));
  const w = weights(p - i);
  return w[0] * curve.power[i - 1] + w[1] * curve.power[i] + w[2] * curve.power[i + 1] + w[3] * curve.power[i + 2];
}

/** Skews (s) within +-range where the power changes sign. */
export function zeroCrossings(curve: SkewCurve, range_s: number, steps = 400): number[] {
  const out: number[] = [];
  let pa = powerAt(curve, -range_s);
  for (let k = 1; k <= steps; k++) {
    const s = -range_s + (2 * range_s * k) / steps, pb = powerAt(curve, s);
    if (pa * pb < 0) out.push(s - ((2 * range_s) / steps) * (pb / (pb - pa)));
    pa = pb;
  }
  return out;
}

/** dP/d(skew) in W/s by central difference over +-1 ns. */
export function slopeAt(curve: SkewCurve, skew_s: number): number {
  const h = 1e-9;
  return (powerAt(curve, skew_s + h) - powerAt(curve, skew_s - h)) / (2 * h);
}
