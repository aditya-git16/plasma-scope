import type { Table } from '../parsers/common';
import { median } from './microdischarge';
import type { Mode, Signals } from './types';

export type TimeMap = { kind: 'column'; column: number; unit: string } | { kind: 'uniform'; dt_ns: number };
export interface VoltageMap { column: number; unit: string; attenuation: number; invert: boolean }
export interface CurrentMap {
  column: number;
  unit: string;
  /** 'direct': recorded in amperes. 'gain': probe factor in A per V. 'shunt': resistance in ohm. */
  conversion: 'direct' | 'gain' | 'shunt';
  value: number;
  invert: boolean;
}
export interface MonitorMap { column: number; unit: string; attenuation: number; cm_nF: number; invert: boolean }

export interface Mapping {
  time: TimeMap;
  v: VoltageMap;
  i: CurrentMap | null;
  m: MonitorMap | null;
}

const SCALE: Record<string, number> = {
  s: 1, ms: 1e-3, 'µs': 1e-6, ns: 1e-9, kV: 1e3, V: 1, mV: 1e-3, A: 1, mA: 1e-3, 'µA': 1e-6,
};

/** A value the file does not state, which the numbers depend on. */
export interface Assumption {
  id: 'channel2' | 'gain' | 'cm' | 'dt' | 'attenuation' | 'joined' | 'tolerances';
  /** May hold LaTeX between dollar signs. */
  message: string;
}

/** The setting an assumption is about. Once the user changes it, the assumption no longer stands. */
export function assumedSetting(id: Assumption['id'], m: Mapping): string {
  if (id === 'channel2') return JSON.stringify([m.i, m.m?.column]);
  if (id === 'gain') return JSON.stringify([m.i?.unit, m.i?.conversion, m.i?.value]);
  if (id === 'cm') return JSON.stringify([m.m?.cm_nF, !m.m]);
  if (id === 'dt') return JSON.stringify(m.time);
  if (id === 'attenuation') return JSON.stringify([m.v.column, m.v.unit, m.v.attenuation]);
  return '';
}

/** First guess at channel roles from names and units. The user can override everything. */
export function suggestMapping(table: Table): { mapping: Mapping; mode: Mode; assumed: Assumption[] } {
  const cols = table.columns, tc = table.timeColumn;
  const time: TimeMap = tc !== null
    ? { kind: 'column', column: tc, unit: cols[tc].unit || 's' }
    : { kind: 'uniform', dt_ns: (table.dt ?? 1e-8) * 1e9 };
  const rest = cols.map((c, k) => ({ ...c, k })).filter((c) => c.k !== tc);
  if (rest.length === 1) throw new Error('This file holds one channel. If the oscilloscope saved each channel separately, select or drop both files together.');
  if (rest.length < 2) throw new Error('Two signal columns are needed: applied voltage and current or monitor voltage.');
  const isCurrent = (c: { name: string; unit: string }) => /A$/.test(c.unit) || /^i|(?<![a-z])(i|curr|current|rogowski|pearson|shunt)(?![a-z])/i.test(c.name);
  const isMonitor = (c: { name: string }) => /(monitor|charge|capac|(?<![a-z])v_?(m|c|cap|q)(?![a-z]))/i.test(c.name);
  const cur = rest.find((c) => isCurrent(c)), mon = rest.find((c) => c !== cur && isMonitor(c));
  const vol = rest.find((c) => c !== cur && c !== mon) ?? rest[0];
  const other = cur || mon ? null : rest.find((c) => c !== vol)!;
  const volt = (u: string) => (/V$/.test(u) ? u : 'V');
  const curCol = cur ?? other;
  const mapping: Mapping = {
    time,
    v: { column: vol.k, unit: volt(vol.unit), attenuation: 1, invert: false },
    i: curCol ? {
      column: curCol.k, unit: curCol.unit || (cur ? 'A' : 'V'),
      conversion: /V$/.test(curCol.unit) || !cur ? 'gain' : 'direct', value: 1, invert: false,
    } : null,
    m: mon ? { column: mon.k, unit: volt(mon.unit), attenuation: 1, cm_nF: 10, invert: false } : null,
  };
  const assumed: Assumption[] = [];
  if (tc === null && table.dt === null) assumed.push({ id: 'dt', message: 'The file has no time axis. The sample interval is set to 10 ns.' });
  if (!cur && !mon) assumed.push({ id: 'channel2', message: 'Channel 2 is not labelled. It is read as a current probe with 1 A/V.' });
  else if (cur && mapping.i!.conversion === 'gain') assumed.push({ id: 'gain', message: 'The current is recorded in volts. The probe factor is set to 1 A/V.' });
  if (mon) assumed.push({ id: 'cm', message: 'The file does not state the monitor capacitance. $C_m$ is set to 10 nF.' });
  let peak = 0;
  for (const y of vol.data) peak = Math.max(peak, Math.abs(y));
  peak *= SCALE[mapping.v.unit];
  if (peak < 100) assumed.push({ id: 'attenuation', message: `The applied voltage peaks at ${+peak.toPrecision(3)} V. If this is the probe output, set the probe attenuation.` });
  return { mapping, mode: !curCol && mon ? 'qv' : 'vi', assumed };
}

export interface Mapped { signals: Signals; notes: string[]; overrange: number }

/** Convert table columns to SI signals on a uniform time grid. */
export function applyMapping(table: Table, map: Mapping): Mapped {
  const notes: string[] = [];
  const column = (k: number) => {
    const c = table.columns[k];
    if (!c) throw new Error(`Column ${k + 1} does not exist in this file.`);
    return c;
  };
  const scaled = (k: number, factor: number) => {
    const d = column(k).data, out = new Float64Array(d.length);
    for (let i = 0; i < d.length; i++) out[i] = d[i] * factor;
    return out;
  };
  const sign = (x: boolean) => (x ? -1 : 1);
  let v = scaled(map.v.column, SCALE[map.v.unit] * map.v.attenuation * sign(map.v.invert));
  let i: Float64Array | null = null, q: Float64Array | null = null;
  let overrange = column(map.v.column).overrange;
  if (map.i) {
    const gain = map.i.conversion === 'direct' ? 1 : map.i.conversion === 'gain' ? map.i.value : 1 / map.i.value;
    if (!Number.isFinite(gain) || gain === 0) throw new Error('The current conversion factor must be a non-zero number.');
    i = scaled(map.i.column, SCALE[map.i.unit] * gain * sign(map.i.invert));
    overrange += column(map.i.column).overrange;
  }
  if (map.m) {
    if (!(map.m.cm_nF > 0)) throw new Error('The monitor capacitance must be positive.');
    q = scaled(map.m.column, SCALE[map.m.unit] * map.m.attenuation * map.m.cm_nF * 1e-9 * sign(map.m.invert));
    overrange += column(map.m.column).overrange;
  }
  if (!i && !q) throw new Error('Assign a column to channel 2: current or monitor capacitor.');
  const n = v.length;
  let t0 = table.t0, dt: number;
  if (map.time.kind === 'uniform') {
    dt = map.time.dt_ns * 1e-9;
    if (!(dt > 0)) throw new Error('The sample interval must be positive.');
  } else {
    const t = column(map.time.column).data, s = SCALE[map.time.unit];
    if (!(t[n - 1] > t[0])) throw new Error('The time column does not increase. Check the column choice or enter a sample interval.');
    const steps = new Float64Array(n - 1);
    for (let k = 1; k < n; k++) {
      steps[k - 1] = (t[k] - t[k - 1]) * s;
      if (steps[k - 1] < 0) throw new Error('The time column runs backwards in places. The file may hold several records.');
    }
    // Least squares over all stamps averages out the rounding of printed times.
    let num = 0, den = 0, mean = 0;
    for (let k = 0; k < n; k++) mean += (t[k] * s) / n;
    for (let k = 0; k < n; k++) { const d = k - (n - 1) / 2; num += d * (t[k] * s - mean); den += d * d; }
    dt = num / den;
    t0 = mean - (dt * (n - 1)) / 2;
    let worst = 0;
    for (let k = 0; k < n; k++) worst = Math.max(worst, Math.abs(t[k] * s - t0 - k * dt));

    const regrid = (y: Float64Array, start: number, step: number, count: number) => {
      const out = new Float64Array(count);
      for (let k = 0, j = 0; k < count; k++) {
        const x = start + k * step;
        while (j < n - 2 && t[j + 1] * s < x) j++;
        const h = (t[j + 1] - t[j]) * s, w = h > 0 ? (x - t[j] * s) / h : 0;
        out[k] = y[j] + Math.min(1, Math.max(0, w)) * (y[j + 1] - y[j]);
      }
      return out;
    };
    // Regular steps with isolated jumps mean missing rows; the nominal step is then the median.
    const step = median(steps);
    let regular = 0, gaps = 0, longest = 0;
    for (const h of steps) {
      if (Math.abs(h - step) < 0.1 * step) regular++;
      if (h > 1.5 * step) { gaps++; longest = Math.max(longest, h); }
    }
    if (gaps && regular > 0.9 * steps.length) {
      const count = Math.round(((t[n - 1] - t[0]) * s) / step) + 1;
      if (count > 4 * n) throw new Error('The time column has a gap longer than the data themselves. The file may hold several records.');
      t0 = t[0] * s;
      dt = ((t[n - 1] - t[0]) * s) / (count - 1);
      v = regrid(v, t0, dt, count); i = i && regrid(i, t0, dt, count); q = q && regrid(q, t0, dt, count);
      notes.push(`${gaps} gap(s) in the time column (longest ${(longest / step).toFixed(1)} samples) were filled by linear interpolation.`);
    } else if (worst > 1.5 * dt) {
      v = regrid(v, t0, dt, n); i = i && regrid(i, t0, dt, n); q = q && regrid(q, t0, dt, n);
      notes.push(`Sample spacing is uneven (up to ${(worst / dt).toFixed(1)} samples from uniform). Data were interpolated onto a uniform ${(dt * 1e9).toPrecision(4)} ns grid.`);
    }
  }
  if (table.skippedRows) notes.push(`${table.skippedRows} incomplete or non-numeric rows were skipped.`);
  return { signals: { t0, dt, n: v.length, v, i, q }, notes, overrange };
}
