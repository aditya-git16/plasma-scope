import { describe, expect, it } from 'vitest';
import { evaluate, prepare } from '../src/core/analysis';
import { fft } from '../src/core/fft';
import { powerAt } from '../src/core/skew';
import { defaultParams } from '../src/core/types';
import { deg, parallelogram, relErr, run, sinePair } from './helpers';

describe('FFT', () => {
  it('matches a direct DFT', () => {
    const n = 64, re = Float64Array.from({ length: n }, (_, k) => Math.sin(k * k)), im = Float64Array.from({ length: n }, (_, k) => Math.cos(3 * k));
    const a = re.slice(), b = im.slice();
    fft(a, b);
    for (const k of [0, 1, 7, 33, 63]) {
      let r = 0, m = 0;
      for (let j = 0; j < n; j++) {
        const c = Math.cos((2 * Math.PI * j * k) / n), s = -Math.sin((2 * Math.PI * j * k) / n);
        r += re[j] * c - im[j] * s; m += re[j] * s + im[j] * c;
      }
      expect(a[k]).toBeCloseTo(r, 10); expect(b[k]).toBeCloseTo(m, 10);
    }
  });
});

describe('gate 1: skew benchmark, S = 100 VA, f = 20 kHz, phi = 89 deg', () => {
  const s = sinePair({});
  const exact = (ns: number) => 100 * Math.cos(89 * deg + 2 * Math.PI * 20e3 * ns * 1e-9);
  it('gives 1.7452406 W at zero skew within 1e-4', () => {
    const { result: r } = run(s);
    expect(exact(0)).toBeCloseTo(1.7452406, 7);
    expect(relErr(r.power, exact(0))).toBeLessThan(1e-4);
    expect(relErr(r.frequency, 20e3)).toBeLessThan(1e-7);
    expect(relErr(r.apparent, 100)).toBeLessThan(1e-5);
    expect(r.phase).toBeCloseTo(89, 4);
    expect(r.powerFactor).toBeCloseTo(Math.cos(89 * deg), 5);
  });
  it('gives 3.001 W at -100 ns and 0.489 W at +100 ns within 1e-3', () => {
    const lo = run(s, { skew_ns: -100 }).result.power, hi = run(s, { skew_ns: 100 }).result.power;
    expect(lo).toBeCloseTo(3.001, 2); expect(hi).toBeCloseTo(0.489, 2);
    expect(relErr(lo, exact(-100))).toBeLessThan(1e-3);
    expect(relErr(hi, exact(100))).toBeLessThan(1e-3);
  });
  it('handles fractional-sample skews and agrees with the lag-correlation curve', () => {
    const p = prepare(s, defaultParams);
    for (const ns of [-250, -133.7, -3.3, 0, 4.9, 57.1, 249]) {
      const direct = evaluate(p, ns).result.power;
      expect(Math.abs(direct - exact(ns))).toBeLessThan(2e-4);
      expect(Math.abs(powerAt(p.curve, ns * 1e-9) - direct)).toBeLessThan(1e-6);
    }
  });
  it('locates the zero crossing at +138.89 ns and the slope at 0.1256 W per 10 ns', () => {
    const { result: r } = run(s);
    expect(r.zeroSkews_ns).toHaveLength(1);
    expect(r.zeroSkews_ns[0]).toBeCloseTo(1e9 / 360 / 20e3, 1);
    expect(relErr(-r.slope_W_per_10ns, 100 * Math.sin(89 * deg) * 2 * Math.PI * 20e3 * 1e-8)).toBeLessThan(1e-3);
  });
  it('is insensitive to coarse sampling and to the starting phase', () => {
    for (const start of [0, 0.7, 2.9]) for (const dt of [1e-8, 1e-7]) {
      const { result: r } = run(sinePair({ start, dt }), { skew_ns: 37 });
      expect(Math.abs(r.power - exact(37))).toBeLessThan(2e-3);
    }
  });
});

describe('gate 2: parallelogram benchmark', () => {
  const cc = 15e-12, cd = 60e-12, ub = 3000, v0 = 8000, f = 20e3, uMin = ub / (1 - cc / cd);
  const area = 4 * cd * ub * (v0 - uMin);
  const { result: r } = run(parallelogram({ cc, cd, ub, v0, f }), { mode: 'qv' });
  it('recovers the loop area within 1e-3', () => {
    expect(uMin).toBeCloseTo(4000, 9);
    expect(area).toBeCloseTo(2.88e-3, 12);
    expect(relErr(r.energy, area)).toBeLessThan(1e-3);
    expect(relErr(r.loopPower, area * f)).toBeLessThan(1e-3);
    expect(relErr(r.fit!.eManley, area)).toBeLessThan(1e-2);
  });
  it('recovers the circuit parameters within 1 %', () => {
    const k = r.fit!;
    expect(k.resolved).toBe(true);
    expect(relErr(k.cCell, cc)).toBeLessThan(0.01);
    expect(relErr(k.cDiel, cd)).toBeLessThan(0.01);
    expect(relErr(k.cGas, 20e-12)).toBeLessThan(0.01);
    expect(relErr(k.ub, ub)).toBeLessThan(0.01);
    expect(relErr(k.uMin, uMin)).toBeLessThan(0.01);
  });
  it('satisfies E = 2 Ub Qtrans and Qtrans = 2 Cd (V0 - Umin)', () => {
    expect(relErr(r.fit!.qTrans, 2 * cd * (v0 - uMin))).toBeLessThan(0.01);
    expect(relErr(2 * ub * r.fit!.qTrans, area)).toBeLessThan(0.01);
  });
  it('gives the same power from the current of the same circuit (V-I mode)', () => {
    const s = parallelogram({ cc, cd, ub, v0, f });
    const i = new Float64Array(s.n);
    for (let k = 1; k < s.n - 1; k++) i[k] = (s.q![k + 1] - s.q![k - 1]) / (2 * s.dt);
    const vi = run({ ...s, i, q: s.q }, { mode: 'vi' }).result;
    expect(relErr(vi.power, area * f)).toBeLessThan(2e-3);
    expect(relErr(vi.cross!.power, area * f)).toBeLessThan(1e-3);
    expect(relErr(vi.fit!.cCell, cc)).toBeLessThan(0.01);
    expect(relErr(vi.fit!.ub, ub)).toBeLessThan(0.01);
  });
  it('accepts manual edge windows', () => {
    const w = { offRise: [-7000, -1000], onRise: [1000, 7000], offFall: [1000, 7000], onFall: [-7000, -1000] } as const;
    const m = run(parallelogram({ cc, cd, ub, v0, f }), { mode: 'qv', edges: structuredClone(w) as never }).result.fit!;
    expect(m.auto).toBe(false);
    expect(relErr(m.cCell, cc)).toBeLessThan(1e-3);
    expect(relErr(m.cDiel, cd)).toBeLessThan(1e-3);
  });
  it('applies the partial-discharging correction (Pipa & Brandenburg Eqs. 28-29)', () => {
    const p = run(parallelogram({ cc, cd, ub, v0, f }), { mode: 'qv', cDielTrue_pF: 80 }).result.fit!.partial!;
    expect(p.alpha).toBeCloseTo(20 / 65, 2);
    expect(p.ub).toBeCloseTo((3000 * (1 - 15 / 80)) / (1 - 15 / 60), -2);
  });
});

describe('gate 3: diagnostic checks', () => {
  const status = (s: Parameters<typeof run>[0], p = {}) => Object.fromEntries(run(s, p).result.checks.map((c) => [c.id, c.status]));
  const clean = sinePair({ phi: 60, cycles: 40.02 });
  it('passes a clean record', () => {
    const c = status(clean);
    expect(c).toMatchObject({ clipping: 'pass', phase: 'pass', polarity: 'pass', cycles: 'pass', offset: 'pass' });
  });
  it('flags clipping but not a coarse unclipped 8-bit sine', () => {
    const quant = (x: Float64Array, lsb: number) => x.map((y) => Math.round(y / lsb) * lsb);
    const eight = { ...clean, v: quant(clean.v, 14142 / 256), i: quant(clean.i!, 0.0566 / 256) };
    expect(status(eight).clipping).toBe('pass');
    expect(status({ ...eight, i: eight.i.map((y) => Math.min(y, 0.025)) }).clipping).toBe('fail');
    expect(status({ ...clean, v: clean.v.map((y) => Math.max(-6000, y)) }).clipping).toBe('fail');
    expect(run(clean, {}, 3).result.checks[0].status).toBe('fail');
  });
  it('does not mistake text rounding of a clean sine for clipping', () => {
    for (const lsb of [0.01, 0.1, 1, 10]) {
      const s = sinePair({ phi: 60, dt: 2e-9, cycles: 4.3 });
      expect(status({ ...s, v: s.v.map((y) => Math.round(y / lsb) * lsb) }).clipping).toBe('pass');
    }
  });
  it('withholds circuit parameters from an ellipse at any phase', () => {
    for (const phi of [30, 60, 75, 80, 85, 89]) {
      const r = run(sinePair({ phi })).result;
      expect(r.fit!.resolved).toBe(false);
      expect(r.checks.find((c) => c.id === 'capacitance')!.status).not.toBe('pass');
    }
  });
  it('flags DC offsets above 2 %', () => {
    expect(status(sinePair({ phi: 60, dcV: 150 })).offset).toBe('warn');
    expect(status(sinePair({ phi: 60, dcI: 0.0006 })).offset).toBe('warn');
    expect(status(sinePair({ phi: 60, dcI: 0.0002 })).offset).toBe('pass');
  });
  it('flags inverted polarity', () => {
    expect(status({ ...clean, i: clean.i!.map((y) => -y) }).polarity).toBe('fail');
    const q = parallelogram({ cc: 15e-12, cd: 60e-12, ub: 3000, v0: 8000, f: 20e3 });
    const r = run({ ...q, q: q.q!.map((y) => -y) }, { mode: 'qv' }).result;
    expect(r.checks.find((c) => c.id === 'polarity')).toMatchObject({ status: 'fail', value: 'clockwise' });
    expect(relErr(r.fit!.cCell, 15e-12)).toBeLessThan(0.01);
  });
  it('flags high capacitive phase with the exact sensitivity', () => {
    const c = run(sinePair({})).result.checks.find((k) => k.id === 'phase')!;
    expect(c.status).toBe('warn');
    expect(c.message).toContain('0.126 W (7.20 %)');
  });
  it('flags non-integer truncation', () => {
    // Bias of the full-record mean: S/(2 w Trec) * [sin(2 start + phi) - sin(2 end + phi)] over S cos(phi).
    const bias = (phi: number) => {
      const end = 2 * Math.PI * 3.3 - 0.8, p = phi * deg;
      return Math.abs((Math.sin(-1.6 + p) - Math.sin(2 * end + p)) / (2 * 2 * Math.PI * 3.3) / Math.cos(p));
    };
    expect(bias(80)).toBeGreaterThan(0.02);
    expect(status(sinePair({ phi: 80, cycles: 3.3 })).cycles).toBe('warn');
    const c = run(sinePair({ phi: 89, cycles: 3.3 })).result.checks.find((k) => k.id === 'cycles')!;
    expect(relErr(parseFloat(c.value) / 100, bias(89))).toBeLessThan(0.01);
  });
  it('flags unphysical and unresolved capacitances', () => {
    expect(['warn', 'fail']).toContain(status(sinePair({})).capacitance);
    const q = parallelogram({ cc: 15e-12, cd: 60e-12, ub: 3000, v0: 8000, f: 20e3 });
    const swapped = { onRise: [-7000, -1000], offRise: [1000, 7000], onFall: [1000, 7000], offFall: [-7000, -1000] };
    expect(status(q, { mode: 'qv', edges: swapped }).capacitance).toBe('fail');
    expect(status(q, { mode: 'qv' }).capacitance).toBe('pass');
  });
});

describe('uncertainty budget', () => {
  it('combines the terms in quadrature', () => {
    const { result: r } = run(sinePair({ dcV: 100, dcI: 0.0004 }), { sigmaSkew_ns: 20, tolV_pct: 3, tolI_pct: 1 });
    const by = Object.fromEntries(r.budget.rows.map((k) => [k.id, k.sigma]));
    expect(relErr(by.skew, 100 * Math.sin(89 * deg) * Math.sin(2 * Math.PI * 20e3 * 20e-9))).toBeLessThan(1e-3);
    expect(by.voltage).toBeCloseTo(0.03 * r.power, 9);
    expect(by.channel2).toBeCloseTo(0.01 * r.power, 9);
    expect(relErr(by.baseline, 0.04)).toBeLessThan(1e-3);
    expect(r.budget.sigma).toBeCloseTo(Math.hypot(...Object.values(by).filter(Number.isFinite)), 9);
  });
  it('reports the exact power change caused by mean subtraction', () => {
    const s = sinePair({ dcV: 100, dcI: 0.0004 });
    const off = run(s).result.power, on = run(s, { subtractMean: true }).result.power;
    expect(off - on).toBeCloseTo(0.04, 5);
    expect(relErr(on, 100 * Math.cos(89 * deg))).toBeLessThan(1e-3);
  });
});

describe('cycle handling', () => {
  it('honours a cycle range and reports per-cycle statistics', () => {
    const { result: r } = run(sinePair({ phi: 60 }), { firstCycle: 3, lastCycle: 6 });
    expect(r.cycles).toBe(4);
    expect(r.firstCycle).toBe(3);
    expect(r.perCycle.power.values).toHaveLength(4);
    expect(r.perCycle.power.std).toBeLessThan(1e-4);
  });
  it('integrates a single pulse with the full-record window', () => {
    const n = 5000, dt = 1e-9, g = Float64Array.from({ length: n }, (_, k) => Math.exp(-(((k - 2500) / 200) ** 2)));
    const s = { t0: 0, dt, n, v: g.map((x) => 1e4 * x), i: g.map((x) => 5 * x), q: null };
    const { result: r } = run(s, { window: 'record', freqOverride_kHz: 1 });
    const E = 5e4 * 200e-9 * Math.sqrt(Math.PI / 2);
    expect(relErr(r.energy, E)).toBeLessThan(1e-6);
    expect(relErr(r.power, E * 1000)).toBeLessThan(1e-6);
    expect(r.fit).toBeNull();
    expect(r.checks[0].status).toBe('pass');
  });
  it('finds the period of a record between one and two periods long', () => {
    for (const start of [0, 1, 2, 4]) {
      const { result: r } = run(sinePair({ phi: 70, cycles: 1.4, start }));
      expect(relErr(r.frequency, 20e3)).toBeLessThan(1e-3);
      expect(relErr(r.power, 100 * Math.cos(70 * deg))).toBeLessThan(0.01);
    }
  });
  it('finds the repetition rate of ringing pulses, not a harmonic', () => {
    // 1 kHz train of 3 kHz ringing pulses: the strongest spectral line is the third harmonic.
    const dt = 1e-6, n = 7300, ring = (k: number, gain: number) => { const t = ((k + 700) % 1000) * dt; return gain * Math.exp(-t / 1.2e-4) * Math.sin(2 * Math.PI * 3e3 * t); };
    const s = { t0: 0, dt, n, v: Float64Array.from({ length: n }, (_, k) => ring(k, 8000)), i: Float64Array.from({ length: n }, (_, k) => ring(k, 0.5)), q: null };
    const { result: r } = run(s);
    let E = 0;
    for (let k = 0; k < 1000; k++) E += (8000 * 0.5 * (ring(k, 1) ** 2)) * dt;
    expect(relErr(r.frequency, 1e3)).toBeLessThan(1e-3);
    expect(relErr(r.energy, E)).toBeLessThan(0.01);
  });
  it('rejects records shorter than one period', () => {
    expect(() => run(sinePair({ cycles: 0.6 }))).toThrow();
  });
});
