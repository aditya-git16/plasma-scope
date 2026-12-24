import { findCycles, fundamental, integrate, integrateProduct, integrateVdQ, stats, wrapDeg, type CycleStats } from './electrical';
import { harmonicSpectrum, type Spectrum } from './fft';
import { extent, fitParallelogram, foldLoops, integrateCurrent, loopArea, type LissajousFit, type Loop } from './lissajous';
import { detectPulses, type PulseResult } from './microdischarge';
import { buildSkewCurve, periodicDerivative, powerAt, shiftSignal, slopeAt, zeroCrossings, type SkewCurve } from './skew';
import { buildBudget, type Budget } from './uncertainty';
import { detectClipping, runChecks, type Check, type ClipInfo } from './diagnostics';
import type { AnalysisParams, Signals } from './types';

/** Everything that does not depend on the timing skew. */
export interface Prepared {
  signals: Signals;
  params: AnalysisParams;
  v: Float64Array;
  /** Channel 2 in the primary mode: current (A) or charge (C). */
  x: Float64Array;
  /** Boundaries of the selected cycles, in samples. */
  bounds: number[];
  availableCycles: number;
  firstCycle: number;
  phase0: number;
  frequency: number;
  period: number;
  curve: SkewCurve;
  /** Power (W) for the opposite DC-subtraction setting minus this one, at a given skew. */
  baseline: (skew_s: number) => number;
  dc: { v: number; x: number; rmsV: number; rmsX: number };
  clipV: ClipInfo;
  clipX: ClipInfo;
  overrange: number;
  dvdt: Float64Array;
  spectrum: Spectrum;
  dvWindow_s: number;
  dqWindow_s: number;
  notes: string[];
}

export interface Result {
  mode: 'vi' | 'qv';
  windowed: boolean;
  skew_ns: number;
  frequency: number;
  sampleRate: number;
  samples: number;
  cycles: number;
  availableCycles: number;
  firstCycle: number;
  tStart: number;
  tEnd: number;
  bounds_s: number[];
  vPeak: number; vPkPk: number; vRms: number;
  iPeak: number; iRms: number;
  apparent: number;
  phase: number;
  powerFactor: number;
  energy: number;
  power: number;
  perCycle: Record<'power' | 'energy' | 'vRms' | 'iRms' | 'vPeak' | 'iPeak' | 'phase' | 'powerFactor' | 'apparent', CycleStats>;
  dc: Prepared['dc'];
  /** Power from the averaged Q-V loop, for comparison with `power`. */
  loopPower: number;
  /** Power from the other recorded channel 2, if the file has both. */
  cross: { label: string; power: number } | null;
  loop: { mean: Loop; cycles: Loop[]; qCentre: number };
  fit: LissajousFit | null;
  curve: { skew_ns: number[]; power: number[] };
  powerZeroSkew: number;
  slope_W_per_10ns: number;
  zeroSkews_ns: number[];
  budget: Budget;
  checks: Check[];
  pulses: PulseResult;
  spectrum: Spectrum;
  notes: string[];
}

/** Waveforms aligned at the current skew, kept for drawing. */
export interface Traces {
  v: Float64Array;
  i: Float64Array;
  q: Float64Array;
  p: Float64Array;
  iDisp: Float64Array;
  iCond: Float64Array;
}

export function prepare(signals: Signals, params: AnalysisParams, overrange = 0): Prepared {
  const { dt, n } = signals, source = params.mode === 'vi' ? signals.i : signals.q;
  if (!source) throw new Error(params.mode === 'vi' ? 'V–I mode needs a current channel.' : 'Q–V mode needs a monitor-capacitor channel.');
  const notes: string[] = [];
  const windowed = params.window === 'cycles';
  let bounds: number[], frequency: number, phase0 = 0, available = 1, firstCycle = 1;
  if (windowed) {
    const found = findCycles(signals.v, dt, params.freqOverride_kHz ? params.freqOverride_kHz * 1e3 : null);
    notes.push(...found.notes);
    available = found.bounds.length - 1;
    firstCycle = Math.min(available, Math.max(1, params.firstCycle ?? 1));
    const last = Math.min(available, Math.max(firstCycle, params.lastCycle ?? available));
    bounds = found.bounds.slice(firstCycle - 1, last + 1);
    frequency = (bounds.length - 1) / ((bounds[bounds.length - 1] - bounds[0]) * dt);
    phase0 = found.phase0;
  } else {
    bounds = [0, n - 1];
    frequency = params.freqOverride_kHz ? params.freqOverride_kHz * 1e3 : 1 / ((n - 1) * dt);
    if (!params.freqOverride_kHz) notes.push('Full-record window: power assumes one event per record length. Enter the repetition rate for the true average.');
  }
  const a = bounds[0], b = bounds[bounds.length - 1], cycles = bounds.length - 1;
  const period = windowed ? 1 / (frequency * dt) : n - 1;

  const dcV = integrate(signals.v, a, b) / (b - a), dcX = integrate(source, a, b) / (b - a);
  const rms = (y: Float64Array) => Math.sqrt(Math.max(0, integrateProduct(y, y, a, b) / (b - a)));
  const dc = { v: dcV, x: dcX, rmsV: rms(signals.v), rmsX: rms(source) };
  const minus = (y: Float64Array, c: number) => y.map((s) => s - c);
  const v = params.subtractMean ? minus(signals.v, dcV) : signals.v;
  const x = params.subtractMean ? minus(source, dcX) : source;

  const range_s = Math.max(params.skewRange_ns, Math.abs(params.skew_ns)) * 1e-9 + params.sigmaSkew_ns * 1e-9;
  const curve = buildSkewCurve(v, x, a, b, dt, params.mode, range_s, period, frequency, cycles);
  // Mean subtraction removes exactly Vmean*Imean (V-I) or Vmean*(net charge per window) (Q-V).
  const sign = params.subtractMean ? 1 : -1;
  const baseline = (skew_s: number) => {
    const y = shiftSignal(source, skew_s / dt, period);
    if (params.mode === 'qv') {
      return (sign * dcV * (integrateVdQ(new Float64Array(n).fill(1), y, a, b)) * frequency) / cycles;
    }
    // integral of (V-Vm)(I-Im) = integral VI - Vm*sum(I) - Im*sum(V) + Vm*Im*T, with Im taken at zero skew.
    const meanI = integrate(y, a, b) / (b - a);
    return sign * dcV * (windowed ? meanI : meanI * (b - a) * dt * frequency);
  };

  const T_s = 1 / frequency;
  const dvWindow_s = params.dvSmooth_ns !== null ? params.dvSmooth_ns * 1e-9 : (windowed ? T_s : (n - 1) * dt) / 100;
  const dqWindow_s = params.dqSmooth_ns !== null ? params.dqSmooth_ns * 1e-9 : (windowed ? T_s : (n - 1) * dt) / 400;
  const spectrumX = params.mode === 'vi' ? x : periodicDerivative(x, dt, dqWindow_s / dt, period);
  return {
    signals, params, v, x, bounds, availableCycles: available, firstCycle, phase0, frequency, period, curve, baseline, dc,
    clipV: detectClipping(signals.v, period), clipX: detectClipping(source, period), overrange,
    dvdt: periodicDerivative(v, dt, dvWindow_s / dt, period), spectrum: harmonicSpectrum(v, spectrumX, a, b, cycles),
    dvWindow_s, dqWindow_s, notes,
  };
}

/** Power (W) from channel-2 signal y in the given mode over the prepared window. */
function meanPower(p: Prepared, y: Float64Array, mode: 'vi' | 'qv'): number {
  const a = p.bounds[0], b = p.bounds[p.bounds.length - 1], dt = p.signals.dt;
  const e = mode === 'vi' ? integrateProduct(p.v, y, a, b) * dt : integrateVdQ(p.v, y, a, b);
  return (e * p.frequency) / (p.bounds.length - 1);
}

export function evaluate(p: Prepared, skew_ns: number): { result: Result; traces: Traces } {
  const { signals, params, v, bounds, frequency, period, curve } = p;
  const { dt, n, t0 } = signals, windowed = params.window === 'cycles', mode = params.mode;
  const a = bounds[0], b = bounds[bounds.length - 1], cycles = bounds.length - 1;
  const x = shiftSignal(p.x, (skew_ns * 1e-9) / dt, period);
  const i = mode === 'vi' ? x : periodicDerivative(x, dt, p.dqWindow_s / dt, period);
  const q = mode === 'qv' ? x : integrateCurrent(x, dt, a, b);

  const per: Record<keyof Result['perCycle'], number[]> = {
    power: [], energy: [], vRms: [], iRms: [], vPeak: [], iPeak: [], phase: [], powerFactor: [], apparent: [],
  };
  let sumV2 = 0, sumI2 = 0, energy = 0, cr = 0, ci = 0, vMax = -Infinity, vMin = Infinity, iPeak = 0;
  for (let c = 0; c < cycles; c++) {
    const s = bounds[c], e = bounds[c + 1], T = e - s;
    const E = mode === 'vi' ? integrateProduct(v, x, s, e) * dt : integrateVdQ(v, x, s, e);
    const v2 = integrateProduct(v, v, s, e), i2 = integrateProduct(i, i, s, e);
    let hi = -Infinity, lo = Infinity, ip = 0;
    for (let k = Math.ceil(s); k <= e; k++) {
      if (v[k] > hi) hi = v[k];
      if (v[k] < lo) lo = v[k];
      const m = Math.abs(i[k]);
      if (m > ip) ip = m;
    }
    // Phase of channel 2 relative to V at the fundamental. Charge lags current by 90 degrees.
    const [vr, vi] = fundamental(v, s, e), [xr, xi] = fundamental(x, s, e);
    let re = xr * vr + xi * vi, im = xi * vr - xr * vi;
    if (mode === 'qv') [re, im] = [-im, re];
    cr += re; ci += im;
    const vr1 = Math.sqrt(v2 / T), ir1 = Math.sqrt(i2 / T), P = windowed ? E / (T * dt) : E * frequency;
    per.energy.push(E); per.power.push(P); per.vRms.push(vr1); per.iRms.push(ir1);
    per.vPeak.push(Math.max(hi, -lo)); per.iPeak.push(ip);
    per.phase.push((Math.atan2(im, re) * 180) / Math.PI);
    per.apparent.push(vr1 * ir1); per.powerFactor.push(P / (vr1 * ir1));
    energy += E; sumV2 += v2; sumI2 += i2;
    vMax = Math.max(vMax, hi); vMin = Math.min(vMin, lo); iPeak = Math.max(iPeak, ip);
  }
  energy /= cycles;
  const power = energy * frequency, vRms = Math.sqrt(sumV2 / (b - a)), iRms = Math.sqrt(sumI2 / (b - a));
  const apparent = vRms * iRms, phase = wrapDeg((Math.atan2(ci, cr) * 180) / Math.PI);

  const loop = foldLoops(v, q, bounds), area = loopArea(loop.mean);
  const fit = windowed
    ? fitParallelogram(loop.mean, params.edges, params.cDielTrue_pF ? params.cDielTrue_pF * 1e-12 : null)
    : null;

  // Displacement current: user value, then the Lissajous fit, then a regression of I on dV/dt.
  let cDisp: number, cSource: PulseResult['cSource'];
  if (params.cCell_pF !== null) { cDisp = params.cCell_pF * 1e-12; cSource = 'user'; }
  else if (fit && fit.resolved) { cDisp = Math.sign(fit.edges[0].slope) * fit.cCell; cSource = 'fit'; }
  else { cDisp = integrateProduct(i, p.dvdt, a, b) / integrateProduct(p.dvdt, p.dvdt, a, b); cSource = 'regression'; }
  const iDisp = new Float64Array(n), iCond = new Float64Array(n), inst = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    iDisp[k] = cDisp * p.dvdt[k];
    iCond[k] = i[k] - iDisp[k];
    inst[k] = v[k] * i[k];
  }
  const pulses = { ...detectPulses(iCond, t0, dt, bounds, p.phase0, params.spikeK, params.spikeSep_ns * 1e-9), cDisp, cSource };

  const skew_s = skew_ns * 1e-9, slope = slopeAt(curve, skew_s) * 1e-8;
  const perCycle = Object.fromEntries(Object.entries(per).map(([k, y]) => [k, stats(y)])) as Result['perCycle'];
  const budget = buildBudget({
    power, cycleStd: perCycle.power.std, cycles, curve, skew_s, sigmaSkew_s: params.sigmaSkew_ns * 1e-9,
    tolV: params.tolV_pct / 100, tolX: params.tolI_pct / 100, baselineDelta: p.baseline(skew_s),
    channel2: mode === 'vi' ? 'Current probe sensitivity' : 'Monitor capacitance Cm',
  });
  const rawE = mode === 'vi' ? integrateProduct(v, x, 0, n - 1) * dt : integrateVdQ(v, x, 0, n - 1);
  const checks = runChecks({
    mode, windowed, clipV: p.clipV, clipX: p.clipX, overrange: p.overrange, phase, power, apparent,
    slopePer10ns: slope, area, rawPower: rawE / ((n - 1) * dt), recordCycles: (n - 1) / period,
    dcV: p.dc.v, rmsV: p.dc.rmsV, dcX: p.dc.x, rmsX: p.dc.rmsX, subtracted: params.subtractMean, fit,
  });
  let cross: Result['cross'] = null;
  if (mode === 'vi' && signals.q) cross = { label: 'Monitor capacitor (Q–V)', power: meanPower(p, signals.q, 'qv') };
  if (mode === 'qv' && signals.i) cross = { label: 'Current probe (V–I)', power: meanPower(p, signals.i, 'vi') };

  const steps = 200, range = params.skewRange_ns;
  const skews = Array.from({ length: steps + 1 }, (_, k) => -range + (2 * range * k) / steps);
  return {
    result: {
      mode, windowed, skew_ns, frequency, sampleRate: 1 / dt, samples: n, cycles, availableCycles: p.availableCycles, firstCycle: p.firstCycle,
      tStart: t0 + a * dt, tEnd: t0 + b * dt, bounds_s: bounds.map((k) => t0 + k * dt),
      vPeak: Math.max(vMax, -vMin), vPkPk: vMax - vMin, vRms, iPeak, iRms, apparent, phase, powerFactor: power / apparent,
      energy, power, perCycle, dc: p.dc, loopPower: area * frequency, cross, loop, fit,
      curve: { skew_ns: skews, power: skews.map((s) => powerAt(curve, s * 1e-9)) },
      powerZeroSkew: powerAt(curve, 0), slope_W_per_10ns: slope,
      zeroSkews_ns: zeroCrossings(curve, range * 1e-9).map((s) => s * 1e9),
      budget, checks, pulses, spectrum: p.spectrum, notes: p.notes,
    },
    traces: { v, i, q, p: inst, iDisp, iCond },
  };
}

export type TraceId = keyof Traces;
export interface WaveView { t: Float64Array; traces: Record<string, Float64Array> }

/** Reduce traces to at most `buckets` min/max pairs over [from, to] seconds. */
export function decimate(s: Signals, traces: Traces, ids: TraceId[], from: number, to: number, buckets: number): WaveView {
  const lo = Math.max(0, Math.floor((from - s.t0) / s.dt)), hi = Math.min(s.n - 1, Math.ceil((to - s.t0) / s.dt));
  const count = Math.max(0, hi - lo + 1), out: Record<string, Float64Array> = {};
  if (count <= 2 * buckets) {
    for (const id of ids) out[id] = traces[id].slice(lo, hi + 1);
    return { t: Float64Array.from({ length: count }, (_, k) => s.t0 + (lo + k) * s.dt), traces: out };
  }
  const w = count / buckets, t = new Float64Array(2 * buckets);
  for (let k = 0; k < buckets; k++) {
    t[2 * k] = s.t0 + (lo + (k + 0.25) * w) * s.dt;
    t[2 * k + 1] = s.t0 + (lo + (k + 0.75) * w) * s.dt;
  }
  for (const id of ids) {
    const y = traces[id], d = new Float64Array(2 * buckets);
    for (let k = 0; k < buckets; k++) {
      const a = lo + Math.floor(k * w), b = Math.min(hi + 1, lo + Math.floor((k + 1) * w));
      let mn = a, mx = a;
      for (let j = a + 1; j < b; j++) { if (y[j] < y[mn]) mn = j; if (y[j] > y[mx]) mx = j; }
      d[2 * k] = y[Math.min(mn, mx)];
      d[2 * k + 1] = y[Math.max(mn, mx)];
    }
    out[id] = d;
  }
  return { t, traces: out };
}

export { extent };
