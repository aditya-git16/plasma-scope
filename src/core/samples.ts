import type { Mapping } from './mapping';
import type { AnalysisParams } from './types';

/** Deterministic generator (mulberry32), so every visitor sees identical samples. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng: () => number): () => number {
  return () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
}

export interface DbdSpec {
  frequency: number;
  v0: number;
  cDiel: number;
  cGas: number;
  ub: number;
  sampleRate: number;
  cycles: number;
  /** Starting phase in cycles. */
  phase: number;
  /** Mean charge per microdischarge (C) in the positive and negative half-cycle. */
  packetPos: number;
  packetNeg: number;
  rise: number;
  decay: number;
  seed: number;
}

/**
 * Series equivalent circuit (gas gap Cg in series with dielectric Cd) driven by
 * a sine. A microdischarge fires whenever the gap voltage passes the burning
 * voltage by half a packet, which holds the mean gap voltage at Ub.
 */
export function simulateDbd(s: DbdSpec) {
  const dt = 1 / s.sampleRate, n = Math.round((s.cycles / s.frequency) * s.sampleRate);
  const warm = Math.round((2 / s.frequency) * s.sampleRate), total = n + warm;
  const sum = s.cDiel + s.cGas, rng = random(s.seed);
  const deposit = new Float64Array(total), w = 2 * Math.PI * s.frequency;
  const drive = (k: number) => s.v0 * Math.sin(w * (k - warm) * dt + 2 * Math.PI * s.phase);
  let q = 0, next = 1;
  for (let k = 0; k < total; k++) {
    const ug = (s.cDiel * drive(k) - q) / sum, mean = ug > 0 ? s.packetPos : s.packetNeg;
    const packet = mean * next;
    if (Math.abs(ug) > s.ub + packet / (2 * sum)) {
      deposit[k] = Math.sign(ug) * packet;
      q += deposit[k];
      next = 0.5 + rng();
    }
  }
  // Two cascaded first-order lags give each packet a fast rise and an exponential tail.
  const v = new Float64Array(n), i = new Float64Array(n), charge = new Float64Array(n);
  const a = 1 - Math.exp(-dt / s.rise), b = 1 - Math.exp(-dt / s.decay), cCell = (s.cDiel * s.cGas) / sum;
  let y1 = 0, y2 = 0, qs = 0;
  for (let k = 0; k < total; k++) {
    y1 += deposit[k] - a * y1;
    y2 += a * y1 - b * y2;
    const step = b * y2;
    qs += step;
    const j = k - warm;
    if (j < 0) continue;
    v[j] = drive(k);
    charge[j] = cCell * v[j] + (qs * s.cDiel) / sum;
    i[j] = cCell * s.v0 * w * Math.cos(w * j * dt + 2 * Math.PI * s.phase) + ((step / dt) * s.cDiel) / sum;
  }
  return { dt, n, v, i, q: charge };
}

export interface Sample {
  id: string;
  name: string;
  filename: string;
  /** Always states that the record is simulated. */
  description: string;
  truth: string;
  text: string;
  mapping: Mapping;
  params: Partial<AnalysisParams>;
}

/** Round to an ADC step and add noise; both in recorded volts. */
function digitise(x: Float64Array, scale: number, noise: number, lsb: number, rng: () => number): Float64Array {
  const g = gaussian(rng);
  return x.map((s) => Math.round((s * scale + noise * g()) / lsb) * lsb);
}

export const dbdTruth: DbdSpec = {
  frequency: 20e3, v0: 7500, cDiel: 40e-12, cGas: 15e-12, ub: 2600, sampleRate: 50e6, cycles: 20.4, phase: -0.11,
  packetPos: 7e-9, packetNeg: 6e-9, rise: 15e-9, decay: 40e-9, seed: 11,
};

export function lissajousCsv(spec: DbdSpec): string {
  const s = simulateDbd(spec), rng = random(spec.seed + 1000);
  const v = digitise(s.v, 1e-3, 8e-3, 5e-3, rng), m = digitise(s.q, 1 / 100e-9, 4e-3, 2e-3, rng);
  const rows = ['Model,PlasmaScope synthetic', 'Firmware Version,none', `Sample Interval,${s.dt.toExponential(6)}`, `Record Length,${s.n}`,
    'Vertical Units,V,V', '', 'TIME,CH1,Vmonitor'];
  for (let k = 0; k < s.n; k++) rows.push(`${(k * s.dt).toExponential(8)},${v[k].toFixed(3)},${m[k].toFixed(3)}`);
  return rows.join('\n');
}

const lissajousMapping: Mapping = {
  time: { kind: 'column', column: 0, unit: 's' },
  v: { column: 1, unit: 'V', attenuation: 1000, invert: false },
  i: null,
  m: { column: 2, unit: 'V', attenuation: 1, cm_nF: 100, invert: false },
};

export const sampleList = [
  { id: 'lissajous', name: 'Barrier discharge, Q–V', note: 'Monitor capacitor. Set to $C_\\mathrm{cell}=10.9$ pF, $C_\\mathrm{diel}=40$ pF and $U_b=2.60$ kV.' },
  { id: 'capacitive', name: 'Nearly capacitive load, V–I', note: 'Set to $P=1.745$ W at $\\varphi=89^\\circ$. A $100$ ns skew changes the power by $72\\,\\%$.' },
  { id: 'filament', name: 'Filamentary discharge, V–I', note: 'Nanosecond current pulses, stronger in the positive half-cycle.' },
] as const;

export function makeSample(id: string): Sample {
  if (id === 'lissajous') {
    const t = dbdTruth;
    return {
      id, name: sampleList[0].name, filename: 'synthetic_dbd_lissajous.csv',
      description: 'Simulated equivalent circuit with microdischarge ripple, 100 nF monitor capacitor, 1000:1 probe, Tektronix-style file.',
      truth: `Ccell ${((t.cDiel * t.cGas) / (t.cDiel + t.cGas) * 1e12).toFixed(2)} pF, Cdiel 40 pF, Ub 2.60 kV, f 20 kHz`,
      text: lissajousCsv(t), mapping: lissajousMapping, params: { mode: 'qv' },
    };
  }
  if (id === 'capacitive') {
    // 5 kV rms x 20 mA rms at 89 degrees: exactly 100 VA and 1.7452 W before digitising.
    const f = 20e3, dt = 1e-8, n = Math.round(10.3 / f / dt), w = 2 * Math.PI * f, phi = (89 * Math.PI) / 180;
    const v = new Float64Array(n), i = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      v[k] = 5000 * Math.SQRT2 * Math.sin(w * k * dt - 0.8);
      i[k] = 0.02 * Math.SQRT2 * Math.sin(w * k * dt - 0.8 + phi);
    }
    const rng = random(22), a = digitise(v, 1e-3, 5e-3, 4e-3, rng), b = digitise(i, 50, 1e-3, 1e-3, rng);
    const rows = ['x-axis,1,2', 'second,Volt,Volt'];
    for (let k = 0; k < n; k++) rows.push(`${(k * dt).toExponential(8)},${a[k].toFixed(3)},${b[k].toFixed(3)}`);
    return {
      id, name: sampleList[1].name, filename: 'synthetic_dbd_high_phase.csv',
      description: 'Simulated sine pair at φ = 89°, S = 100 VA, 50 Ω shunt, 1000:1 probe, Keysight-style file. A 100 ns skew changes the power by 72 %.',
      truth: 'P 1.7452 W, S 100 VA, φ 89°, f 20 kHz', text: rows.join('\n'),
      mapping: {
        time: { kind: 'column', column: 0, unit: 's' },
        v: { column: 1, unit: 'V', attenuation: 1000, invert: false },
        i: { column: 2, unit: 'V', conversion: 'shunt', value: 50, invert: false },
        m: null,
      },
      params: { mode: 'vi' },
    };
  }
  const spec: DbdSpec = {
    frequency: 20e3, v0: 7000, cDiel: 30e-12, cGas: 6e-12, ub: 3500, sampleRate: 250e6, cycles: 5.25, phase: -0.08,
    packetPos: 5e-9, packetNeg: 2e-9, rise: 5e-9, decay: 14e-9, seed: 33,
  };
  const s = simulateDbd(spec), rng = random(34);
  const v = digitise(s.v, 1e-3, 5e-3, 4e-3, rng), i = digitise(s.i, 100, 0.03, 0.02, rng); // 0.1 V/A, in mV
  const rows = ['Time,Channel A,Channel B', '(us),(V),(mV)', ''];
  for (let k = 0; k < s.n; k++) rows.push(`${(k * s.dt * 1e6).toFixed(3)},${v[k].toFixed(3)},${i[k].toFixed(2)}`);
  return {
    id: 'filament', name: sampleList[2].name, filename: 'synthetic_dbd_filamentary.csv',
    description: 'Simulated filamentary discharge with stronger positive than negative pulses, 0.1 V/A current monitor, 1000:1 probe, PicoScope-style file.',
    truth: 'Ccell 5.00 pF, Cdiel 30 pF, Ub 3.50 kV, f 20 kHz', text: rows.join('\r\n'),
    mapping: {
      time: { kind: 'column', column: 0, unit: 'µs' },
      v: { column: 1, unit: 'V', attenuation: 1000, invert: false },
      i: { column: 2, unit: 'mV', conversion: 'gain', value: 10, invert: false },
      m: null,
    },
    params: { mode: 'vi' },
  };
}

/** Simulated voltage series sharing the Lissajous sample's probe setup. */
export function sampleSeries(): { filename: string; text: string }[] {
  return [4.5, 5.25, 6, 6.75, 7.5, 8.25].map((kv, k) => ({
    filename: `synthetic_series_${kv.toFixed(2)}kV.csv`,
    text: lissajousCsv({ ...dbdTruth, v0: kv * 1e3, cycles: 10.3, seed: 100 + k }),
  }));
}
