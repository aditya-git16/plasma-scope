import { sampleAt } from './electrical';
import type { EdgeId, EdgeWindows } from './types';

/** Closed loop sampled at equal phase steps. V in volts, Q in coulombs. */
export interface Loop {
  v: Float64Array;
  q: Float64Array;
}

/** Charge from current by trapezoidal integration, with the linear drift over [a, b] removed. */
export function integrateCurrent(i: Float64Array, dt: number, a: number, b: number): Float64Array {
  const n = i.length, q = new Float64Array(n);
  for (let k = 1; k < n; k++) q[k] = q[k - 1] + 0.5 * (i[k] + i[k - 1]) * dt;
  const drift = (sampleAt(q, b) - sampleAt(q, a)) / (b - a);
  const offset = sampleAt(q, a);
  for (let k = 0; k < n; k++) q[k] -= offset + drift * (k - a);
  return q;
}

/** Resample every cycle onto `points` equal phase steps and average them. */
export function foldLoops(v: Float64Array, q: Float64Array, bounds: number[], points = 500) {
  const cycles: Loop[] = [];
  const mean: Loop = { v: new Float64Array(points), q: new Float64Array(points) };
  const count = bounds.length - 1;
  for (let c = 0; c < count; c++) {
    const loop: Loop = { v: new Float64Array(points), q: new Float64Array(points) };
    const a = bounds[c], T = bounds[c + 1] - a;
    for (let k = 0; k < points; k++) {
      const p = a + (T * k) / points;
      loop.v[k] = sampleAt(v, p);
      loop.q[k] = sampleAt(q, p);
      mean.v[k] += loop.v[k] / count;
      mean.q[k] += loop.q[k] / count;
    }
    cycles.push(loop);
  }
  // The origin of Q is arbitrary, so the averaged loop is centred on zero charge.
  const [lo, hi] = extent(mean.q), centre = 0.5 * (lo + hi);
  for (const loop of [mean, ...cycles]) for (let k = 0; k < points; k++) loop.q[k] -= centre;
  return { mean, cycles, qCentre: centre };
}

export function extent(x: Float64Array): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < x.length; k++) {
    if (x[k] < lo) lo = x[k];
    if (x[k] > hi) hi = x[k];
  }
  return [lo, hi];
}

/** Signed shoelace area of a closed loop, integral of V dQ (J). Positive is counter-clockwise. */
export function loopArea({ v, q }: Loop): number {
  let area = 0;
  for (let k = 0, j = v.length - 1; k < v.length; j = k++) area += 0.5 * (v[j] * q[k] - v[k] * q[j]);
  return area;
}

export interface EdgeFit {
  id: EdgeId;
  window: [number, number];
  /** Q = intercept + slope * V. */
  slope: number;
  intercept: number;
  r2: number;
  points: number;
}

export interface LissajousFit {
  edges: EdgeFit[];
  auto: boolean;
  /** False without two distinct slopes, or if an ellipse (no discharge) describes the loop better. */
  resolved: boolean;
  cCell: number;
  /** Effective dielectric capacitance, the measured plasma-on slope. */
  cDiel: number;
  cGas: number;
  ub: number;
  uMin: number;
  v0: number;
  qTrans: number;
  dQ: number;
  /** Energy of the ideal parallelogram, 4 Cd Ub (V0 - Umin). */
  eManley: number;
  minR2: number;
  /** Corners of the fitted parallelogram (V, C), empty if unresolved. */
  corners: [number, number][];
  /**
   * Partial-surface-discharging correction, when the true Cd is supplied. The gap
   * capacitance and gap charge above assume that the measured slope is Cd, so they
   * change too. Umin and the loop energy do not.
   */
  partial: { alpha: number; beta: number; ub: number; cGas: number; qTrans: number } | null;
}

interface Branch { v: number[]; q: number[]; w: number[] }

/** Split the loop at its voltage extrema. Both branches are ordered in time. */
function branches({ v, q }: Loop): { rise: Branch; fall: Branch } {
  const n = v.length;
  let lo = 0, hi = 0;
  for (let k = 1; k < n; k++) {
    if (v[k] < v[lo]) lo = k;
    if (v[k] > v[hi]) hi = k;
  }
  const take = (from: number, to: number): Branch => {
    const b: Branch = { v: [], q: [], w: [] };
    for (let k = from; ; k = (k + 1) % n) {
      b.v.push(v[k]); b.q.push(q[k]);
      // Weight by voltage travelled, so bunched samples near the extrema do not dominate.
      b.w.push(Math.abs(v[(k + 1) % n] - v[(k + n - 1) % n]) / 2);
      if (k === to) return b;
    }
  };
  return { rise: take(lo, hi), fall: take(hi, lo) };
}

interface Line { slope: number; intercept: number; sse: number; r2: number; points: number }

/** Weighted least squares over [from, to) using plain sums. */
function fitLine(b: Branch, use: (k: number) => boolean): Line {
  let s = 0, sv = 0, sq = 0, points = 0;
  for (let k = 0; k < b.v.length; k++) if (use(k)) { s += b.w[k]; sv += b.w[k] * b.v[k]; sq += b.w[k] * b.q[k]; points++; }
  const mv = sv / s, mq = sq / s;
  let vv = 0, vq = 0, qq = 0;
  for (let k = 0; k < b.v.length; k++) if (use(k)) {
    const dv = b.v[k] - mv, dq = b.q[k] - mq;
    vv += b.w[k] * dv * dv; vq += b.w[k] * dv * dq; qq += b.w[k] * dq * dq;
  }
  if (points < 3 || !(vv > 0)) return { slope: NaN, intercept: NaN, sse: Infinity, r2: NaN, points };
  const slope = vq / vv, sse = Math.max(0, qq - slope * vq);
  return { slope, intercept: mq - slope * mv, sse, r2: qq > 0 ? 1 - sse / qq : NaN, points };
}

/** Two-means clustering of local dQ/dV slopes. Returns the threshold between the clusters. */
function slopeThreshold(slopes: number[]): number {
  let lo = Math.min(...slopes), hi = Math.max(...slopes);
  for (let it = 0; it < 50; it++) {
    const cut = 0.5 * (lo + hi);
    const a = slopes.filter((s) => s <= cut), b = slopes.filter((s) => s > cut);
    if (!a.length || !b.length) break;
    const na = a.reduce((x, y) => x + y, 0) / a.length, nb = b.reduce((x, y) => x + y, 0) / b.length;
    if (na === lo && nb === hi) break;
    lo = na; hi = nb;
  }
  return 0.5 * (lo + hi);
}

/**
 * Index where a branch changes from the plasma-off to the plasma-on slope.
 * Slope clustering gives the first estimate, then the split with the smallest
 * two-line residual within +-20 % of the branch is taken.
 */
function findBreak(b: Branch): number {
  const n = b.v.length, span = Math.abs(b.v[n - 1] - b.v[0]);
  const dist = b.v.map((x) => Math.abs(x - b.v[0]) / span);
  const local: number[] = [], at: number[] = [];
  for (let c = 0.05; c <= 0.951; c += 0.025) {
    const line = fitLine(b, (k) => Math.abs(dist[k] - c) <= 0.05);
    if (Number.isFinite(line.slope)) { local.push(line.slope); at.push(c); }
  }
  let guess = 0.5;
  if (local.length > 4) {
    const cut = slopeThreshold(local);
    let best = Infinity;
    for (let s = 1; s < local.length; s++) {
      let wrong = 0;
      for (let k = 0; k < local.length; k++) if (local[k] > cut !== k >= s) wrong++;
      if (wrong < best) { best = wrong; guess = 0.5 * (at[s - 1] + at[s]); }
    }
  }
  let bestK = Math.floor(n / 2), bestSse = Infinity;
  for (let k = 4; k < n - 4; k++) {
    if (Math.abs(dist[k] - guess) > 0.2 || dist[k] < 0.05 || dist[k] > 0.95) continue;
    const sse = fitLine(b, (j) => j <= k).sse + fitLine(b, (j) => j >= k).sse;
    if (sse < bestSse) { bestSse = sse; bestK = k; }
  }
  return bestK;
}

/** Fraction trimmed from each end of an automatic edge window, away from the rounded corners. */
const GUARD = 0.12;

function autoWindows(rise: Branch, fall: Branch): EdgeWindows {
  const pair = (b: Branch): [[number, number], [number, number]] => {
    const v0 = b.v[0], vb = b.v[findBreak(b)], v1 = b.v[b.v.length - 1];
    const trim = (a: number, c: number): [number, number] => {
      const x = a + GUARD * (c - a), y = c - GUARD * (c - a);
      return [Math.min(x, y), Math.max(x, y)];
    };
    return [trim(v0, vb), trim(vb, v1)];
  };
  const [offRise, onRise] = pair(rise), [offFall, onFall] = pair(fall);
  return { offRise, onRise, offFall, onFall };
}

const intersect = (a: EdgeFit, b: EdgeFit): [number, number] => {
  const v = (b.intercept - a.intercept) / (a.slope - b.slope);
  return [v, a.intercept + a.slope * v];
};

/**
 * Squared residual of the loop against a linear lossy load, Q = a + b V + c dV/dphase.
 * Without a discharge the loop is such a curve (an ellipse for a sine), and no
 * parallelogram should be read into it.
 */
function linearLoadResidual({ v, q }: Loop): number {
  const n = v.length, h = 5, d = new Float64Array(n);
  let mv = 0, mq = 0;
  for (let k = 0; k < n; k++) { d[k] = v[(k + h) % n] - v[(k + n - h) % n]; mv += v[k] / n; mq += q[k] / n; }
  let vv = 0, dd = 0, vd = 0, vq = 0, dq = 0, qq = 0; // d has zero mean around a closed loop
  for (let k = 0; k < n; k++) {
    const a = v[k] - mv, b = q[k] - mq;
    vv += a * a; dd += d[k] * d[k]; vd += a * d[k]; vq += a * b; dq += d[k] * b; qq += b * b;
  }
  const det = vv * dd - vd * vd;
  return qq - (vq * (vq * dd - dq * vd) + dq * (dq * vv - vq * vd)) / det;
}

/** Squared residual of the loop against the four fitted edges. */
function parallelogramResidual({ v, q }: Loop, e: EdgeFit[]): number {
  const n = v.length, at = (k: number, x: number) => e[k].intercept + e[k].slope * x;
  let lo = 0, hi = 0, sum = 0;
  for (let k = 1; k < n; k++) { if (v[k] < v[lo]) lo = k; if (v[k] > v[hi]) hi = k; }
  for (let k = 0; k < n; k++) {
    const rising = (k - lo + n) % n <= (hi - lo + n) % n;
    const model = rising ? Math.max(at(0, v[k]), at(1, v[k])) : Math.min(at(2, v[k]), at(3, v[k]));
    sum += (q[k] - model) ** 2;
  }
  return sum;
}

/** Fit the two plasma-off and two plasma-on edges and derive the equivalent-circuit parameters. */
export function fitParallelogram(loop: Loop, manual: EdgeWindows | null, cDielTrue: number | null): LissajousFit {
  // Orient the loop so that Q rises with V, as for a correctly wired channel.
  let corr = 0;
  for (let k = 0; k < loop.v.length; k++) corr += loop.v[k] * loop.q[k];
  const sign = corr < 0 ? -1 : 1;
  const oriented: Loop = sign < 0 ? { v: loop.v, q: loop.q.map((x) => -x) } : loop;
  const { rise, fall } = branches(oriented);
  const windows = manual ?? autoWindows(rise, fall);
  const edges = (['offRise', 'onRise', 'offFall', 'onFall'] as EdgeId[]).map((id): EdgeFit => {
    const b = id.endsWith('Rise') ? rise : fall, [lo, hi] = windows[id];
    const { slope, intercept, r2, points } = fitLine(b, (k) => b.v[k] >= lo && b.v[k] <= hi);
    return { id, window: [lo, hi], slope, intercept, r2, points };
  });
  const [offRise, onRise, offFall, onFall] = edges;
  const cCell = 0.5 * (offRise.slope + offFall.slope), cDiel = 0.5 * (onRise.slope + onFall.slope);
  const cGas = (cCell * cDiel) / (cDiel - cCell);
  const [vLo, vHi] = extent(oriented.v), [qLo, qHi] = extent(oriented.q);
  const v0 = 0.5 * (vHi - vLo), vMid = 0.5 * (vHi + vLo), qMid = 0.5 * (qHi + qLo);
  // Horizontal half-separation of the plasma-on edges at mid charge.
  const ub = 0.5 * Math.abs((qMid - onRise.intercept) / onRise.slope - (qMid - onFall.intercept) / onFall.slope);
  const ratio = 1 - cCell / cDiel;
  const uMin = ub / ratio;
  // Vertical separation of the plasma-off edges, scaled from external to gas-gap charge.
  const dQoff = Math.abs(offRise.intercept + offRise.slope * vMid - offFall.intercept - offFall.slope * vMid);
  const qTrans = dQoff / ratio;
  const resolved = cCell > 0 && cDiel / cCell > 1.2 && parallelogramResidual(oriented, edges) < linearLoadResidual(oriented);
  const corners = resolved
    ? [intersect(offRise, onRise), intersect(onRise, offFall), intersect(offFall, onFall), intersect(onFall, offRise)]
      .map(([v, q]): [number, number] => [v, sign * q])
    : [];
  let partial: LissajousFit['partial'] = null;
  if (cDielTrue && resolved) {
    const alpha = (cDielTrue - cDiel) / (cDielTrue - cCell);
    const whole = 1 - cCell / cDielTrue;
    partial = { alpha, beta: 1 - alpha, ub: (ub * whole) / ratio, cGas: cCell / whole, qTrans: dQoff / whole };
  }
  return {
    edges: edges.map((e) => ({ ...e, slope: sign * e.slope, intercept: sign * e.intercept })),
    auto: !manual, resolved, cCell, cDiel, cGas, ub, uMin, v0, qTrans, dQ: qHi - qLo,
    eManley: 4 * cDiel * ub * (v0 - uMin),
    minR2: Math.min(...edges.map((e) => e.r2)), corners, partial,
  };
}
