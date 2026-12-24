// Checks against models and formulas that share no code with the application.
import { describe, expect, it } from 'vitest';
import type { Signals } from '../src/core/types';
import { relErr, run } from './helpers';

/** Seeded generator, so every run draws the same cases. */
function random(seed: number) {
  const next = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  return { between: (a: number, b: number) => a + (b - a) * next(), normal: () => Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next()) };
}

interface Region { cGas: number; cDiel: number; ub: number }
/** Areas of a reactor in parallel. In each, the gap voltage is held at ub by moving charge across the gap. */
function reactor(o: { f: number; v0: number; regions: Region[]; dt: number; cycles: number; start?: number; noise?: number }, draw = random(3)): Signals {
  const { f, v0, regions, dt, cycles, start = 0.3, noise = 0 } = o, n = Math.round(cycles / f / dt), warm = Math.round(3 / f / dt);
  const v = new Float64Array(n), q = new Float64Array(n), moved = regions.map(() => 0);
  let top = 0;
  for (let k = -warm; k < n; k++) {
    const u = v0 * Math.sin(2 * Math.PI * f * k * dt + start);
    let total = 0;
    regions.forEach((r, j) => {
      let gap = (r.cDiel * u - moved[j]) / (r.cDiel + r.cGas);
      if (Math.abs(gap) > r.ub) { gap = Math.sign(gap) * r.ub; moved[j] = r.cDiel * u - gap * (r.cDiel + r.cGas); }
      total += r.cDiel * (u - gap);
    });
    if (k >= 0) { v[k] = u; q[k] = total; top = Math.max(top, Math.abs(total)); }
  }
  if (noise) for (let k = 0; k < n; k++) { v[k] += noise * v0 * draw.normal(); q[k] += noise * top * draw.normal(); }
  return { t0: 0, dt, n, v, i: null, q };
}

describe('independent checks', () => {
  it.each([[0, 1e-4, 1e-4], [0.005, 0.005, 0.03]])('recovers 25 random reactors with %f noise', (noise, powerLimit, circuitLimit) => {
    const draw = random(7);
    for (let k = 0; k < 25; k++) {
      const f = draw.between(1e3, 80e3), cDiel = draw.between(20, 400) * 1e-12, cGas = cDiel * draw.between(0.08, 0.55), ub = draw.between(800, 4000);
      const uMin = ub * (1 + cGas / cDiel), v0 = uMin * draw.between(1.35, 3.5);
      const s = reactor({ f, v0, regions: [{ cGas, cDiel, ub }], dt: 1 / f / draw.between(1500, 6000), cycles: draw.between(4, 9), start: draw.between(0, 6), noise }, draw);
      const { result: r } = run(s, { mode: 'qv' }), c = r.fit!;
      expect(relErr(r.power, f * 4 * cDiel * ub * (v0 - uMin))).toBeLessThan(powerLimit);
      expect(c.resolved).toBe(true);
      for (const [got, want] of [[c.cDiel, cDiel], [c.cCell, (cGas * cDiel) / (cGas + cDiel)], [c.cGas, cGas], [c.ub, ub], [c.uMin, uMin], [c.qTrans, 2 * cDiel * (v0 - uMin)]]) {
        expect(relErr(got, want)).toBeLessThan(circuitLimit);
      }
    }
  });
  it('corrects every circuit value when part of the electrode does not discharge', () => {
    const cDiel = 60e-12, cGas = 20e-12, ub = 3000, uMin = 4000, v0 = 9000;
    for (const idle of [0.2, 0.5]) {
      const s = reactor({ f: 20e3, v0, dt: 1e-8, cycles: 5.3, regions: [{ cGas: cGas * (1 - idle), cDiel: cDiel * (1 - idle), ub }, { cGas: cGas * idle, cDiel: cDiel * idle, ub: Infinity }] });
      const c = run(s, { mode: 'qv', cDielTrue_pF: 60 }).result.fit!, p = c.partial!;
      for (const [got, want] of [[p.alpha, idle], [p.ub, ub], [p.cGas, cGas], [c.uMin, uMin], [p.qTrans, 2 * cDiel * (1 - idle) * (v0 - uMin)]]) expect(relErr(got, want)).toBeLessThan(1e-3);
      expect(c.cGas).toBeGreaterThan(1.05 * cGas); // the uncorrected reading is biased, as the Theory page says
    }
  });
  it('matches the power of a harmonic series, with and without skew', () => {
    const draw = random(11), f = 20e3, dt = 1e-8, w = 2 * Math.PI * f;
    for (let c = 0; c < 10; c++) {
      const terms = [1, 3, 5, 7].map((h) => ({ h, v: h === 1 ? 7000 : draw.between(0, 400), i: draw.between(0, 0.03) / h, a: draw.between(0, 6), lead: draw.between(-1.6, 1.6) }));
      const n = Math.round(draw.between(3, 9) / f / dt), ns = draw.between(-200, 200);
      const sum = (of: (t: (typeof terms)[0], k: number) => number) => Float64Array.from({ length: n }, (_, k) => terms.reduce((s, t) => s + of(t, k), 0));
      const v = sum((t, k) => t.v * Math.sin(t.h * w * k * dt + t.a)), i = sum((t, k) => t.i * Math.sin(t.h * w * k * dt + t.a + t.lead));
      const exact = terms.reduce((s, t) => s + 0.5 * t.v * t.i * Math.cos(t.lead + t.h * w * ns * 1e-9), 0);
      const { result: r } = run({ t0: 0, dt, n, v, i, q: null }, { skew_ns: ns });
      expect(Math.abs(r.power - exact) / r.apparent).toBeLessThan(1e-5);
    }
  });
  it('places pulses at the right phase in records with a fractional cycle', () => {
    const draw = random(5), f = 20e3, dt = 4e-9, w = 2 * Math.PI * f;
    for (const cycles of [2.5, 5.25]) for (const start of [0.4, 1.9, 3.5, 5.1]) {
      const n = Math.round(cycles / f / dt), v = new Float64Array(n), i = new Float64Array(n);
      for (let k = 0; k < n; k++) {
        const a = w * k * dt + start, off = ((((a / (2 * Math.PI)) % 1) * 360) - 60) / 360 / f;
        v[k] = 7000 * Math.sin(a) + 20 * draw.normal();
        i[k] = 0.004 * Math.cos(a) + 0.0002 * draw.normal() + 0.1 * Math.exp(-((off / 15e-9) ** 2));
      }
      const strong = run({ t0: 0, dt, n, v, i, q: null }).result.pulses.pulses.filter((p) => p.peak > 0.05);
      expect(strong.length).toBeGreaterThan(1);
      for (const p of strong) expect(Math.abs(p.phase - 60)).toBeLessThan(0.2);
    }
  });
  it('quotes an uncertainty that covers the stated probe errors', () => {
    const draw = random(13), f = 20e3, dt = 1e-7, n = 2100, w = 2 * Math.PI * f, phi = (85 * Math.PI) / 180, trials = 300;
    let one = 0, two = 0;
    for (let c = 0; c < trials; c++) {
      const gv = 1 + 0.03 * draw.normal(), gi = 1 + 0.01 * draw.normal(), late = 10e-9 * draw.normal();
      const v = Float64Array.from({ length: n }, (_, k) => 5000 * Math.SQRT2 * gv * Math.sin(w * k * dt + 0.4));
      const i = Float64Array.from({ length: n }, (_, k) => 0.02 * Math.SQRT2 * gi * Math.sin(w * (k * dt - late) + 0.4 + phi));
      const { result: r } = run({ t0: 0, dt, n, v, i, q: null }), z = Math.abs(r.power - 100 * Math.cos(phi)) / r.budget.sigma;
      if (z < 1) one++;
      if (z < 2) two++;
    }
    expect(Math.abs(one / trials - 0.683)).toBeLessThan(0.08); // three binomial standard deviations
    expect(two / trials).toBeGreaterThan(0.91);
  });
});
