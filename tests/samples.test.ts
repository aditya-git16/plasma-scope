import { describe, expect, it } from 'vitest';
import { applyMapping } from '../src/core/mapping';
import { makeSample, sampleSeries, simulateDbd, dbdTruth } from '../src/core/samples';
import { integrateVdQ } from '../src/core/electrical';
import { detectPulses } from '../src/core/microdischarge';
import { parseText } from '../src/parsers/detect';
import { relErr, run } from './helpers';

const load = (id: string) => {
  const s = makeSample(id), table = parseText(s.text);
  const mapped = applyMapping(table, s.mapping);
  return { s, table, r: run(mapped.signals, s.params, mapped.overrange).result, signals: mapped.signals };
};

describe('bundled samples run through the real importer', () => {
  it('Lissajous sample recovers the simulated circuit', () => {
    const { r, table } = load('lissajous');
    expect(table.format).toBe('tektronix');
    expect(relErr(r.frequency, 20e3)).toBeLessThan(1e-3);
    expect(relErr(r.fit!.cCell, 10.909e-12)).toBeLessThan(0.05);
    expect(relErr(r.fit!.cDiel, 40e-12)).toBeLessThan(0.05);
    expect(relErr(r.fit!.ub, 2600)).toBeLessThan(0.05);
    const sim = simulateDbd(dbdTruth), T = 2500, a = Math.ceil(r.tStart / sim.dt);
    const truth = (integrateVdQ(sim.v, sim.q, a, a + T * r.cycles) / r.cycles) * 20e3;
    expect(relErr(r.power, truth)).toBeLessThan(0.005);
    expect(r.checks.every((c) => c.status === 'pass')).toBe(true);
  });
  it('capacitive sample gives 1.745 W and a phase warning', () => {
    const { r, table } = load('capacitive');
    expect(table.format).toBe('keysight');
    expect(relErr(r.power, 1.7452406)).toBeLessThan(0.003);
    expect(relErr(r.apparent, 100)).toBeLessThan(1e-3);
    expect(r.checks.find((c) => c.id === 'phase')!.status).toBe('warn');
  });
  it('filamentary sample shows stronger, rarer positive pulses', () => {
    const { r, table } = load('filament');
    expect(table.format).toBe('picoscope');
    expect(relErr(r.fit!.cCell, 5e-12)).toBeLessThan(0.05);
    expect(relErr(r.fit!.ub, 3500)).toBeLessThan(0.05);
    const pos = r.pulses.pulses.filter((p) => p.peak > 0), neg = r.pulses.pulses.filter((p) => p.peak < 0);
    const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
    expect(mean(pos.map((p) => p.peak))).toBeGreaterThan(1.5 * mean(neg.map((p) => -p.peak)));
    expect(r.pulses.negativePerCycle).toBeGreaterThan(1.5 * r.pulses.positivePerCycle);
    // Mean external charge per positive pulse is 5 nC * Cd / (Cd + Cg).
    expect(relErr(mean(pos.map((p) => p.charge)), (5e-9 * 30) / 36)).toBeLessThan(0.1);
  });
  it('voltage series increases in power', () => {
    const m = makeSample('lissajous');
    const p = sampleSeries().map((f) => run(applyMapping(parseText(f.text), m.mapping).signals, { mode: 'qv' }).result.power);
    for (let k = 1; k < p.length; k++) expect(p[k]).toBeGreaterThan(p[k - 1]);
  });
});

describe('pulse detector', () => {
  it('counts, signs and integrates isolated Gaussian pulses', () => {
    const n = 10000, dt = 1e-9, x = new Float64Array(n), amp = [0.1, 0.05, -0.08], at = [1000, 3000, 7000], w = 8;
    for (let k = 0; k < n; k++) {
      x[k] = 1e-5 * Math.sin(k * 12.9898);
      at.forEach((c, j) => { x[k] += amp[j] * Math.exp(-(((k - c) / w) ** 2)); });
    }
    const r = detectPulses(x, 0, dt, [0, 9999], 0, 8, 40e-9);
    expect(r.pulses.map((p) => Math.sign(p.peak))).toEqual([1, 1, -1]);
    r.pulses.forEach((p, j) => {
      expect(relErr(p.charge, amp[j] * w * dt * Math.sqrt(Math.PI))).toBeLessThan(0.03);
      expect(p.phase).toBeCloseTo((360 * at[j]) / 9999, 0);
    });
  });
  it('merges pulses closer than the minimum separation', () => {
    const x = new Float64Array(2000).map((_, k) => 1e-5 * Math.sin(k * 7.7) + 0.1 * Math.exp(-(((k - 1000) / 5) ** 2)) + 0.08 * Math.exp(-(((k - 1030) / 5) ** 2)));
    expect(detectPulses(x, 0, 1e-9, [0, 1999], 0, 8, 10e-9).pulses).toHaveLength(2);
    expect(detectPulses(x, 0, 1e-9, [0, 1999], 0, 8, 60e-9).pulses).toHaveLength(1);
  });
});

describe('gate 5: speed', () => {
  // A time limit means nothing on a shared build machine, so it is checked only locally.
  it.skipIf(process.env.CI)('analyses 65,000 rows in under 100 ms', () => {
    const { signals } = load('filament');
    expect(signals.n).toBeGreaterThan(65000);
    run(signals); // warm the JIT, as a second interaction would
    const t = performance.now();
    run(signals);
    const ms = performance.now() - t;
    console.info(`${signals.n} samples: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(100);
  });
});
