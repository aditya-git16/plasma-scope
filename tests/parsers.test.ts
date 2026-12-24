import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyMapping, suggestMapping } from '../src/core/mapping';
import { decodeBytes, parseText } from '../src/parsers/detect';
import { mergeChannels } from '../src/parsers/merge';

const read = (name: string) => {
  const b = readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
  return decodeBytes(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
};
const V = (k: number) => 8 * Math.sin(2 * Math.PI * 20e3 * k * 1e-6);
const I = (k: number) => 0.02 * Math.cos(2 * Math.PI * 20e3 * k * 1e-6);

// [file, format, rows, V unit scale to volts, channel-2 scale to amperes, digits]
const cases: [string, string, number, number, number][] = [
  ['tektronix_tds.csv', 'tektronix', 60, 1, 1],
  ['tektronix_mso.csv', 'tektronix', 60, 1, 1],
  ['rigol_ds1000z.csv', 'rigol', 60, 1, 1],
  ['rigol_tinc.csv', 'rigol', 60, 1, 1],
  ['rigol_time.csv', 'rigol', 60, 1, 1],
  ['keysight.csv', 'keysight', 60, 1, 1],
  ['picoscope.csv', 'picoscope', 60, 1, 1],
  ['picoscope_german.csv', 'picoscope', 60, 1e3, 1],
  ['generic_comments.csv', 'generic', 59, 1e3, 1],
  ['generic_bare.csv', 'generic', 60, 1, 1],
];

describe('gate 4: oscilloscope files', () => {
  it.each(cases)('%s is read as %s', (file, format, rows, vs, is) => {
    const table = parseText(read(file));
    expect(table.format).toBe(format);
    expect(table.rows).toBe(rows);
    const { mapping } = suggestMapping(table);
    const { signals: s } = applyMapping(table, mapping);
    expect(s.dt).toBeCloseTo(1e-6, 12);
    expect(s.t0).toBeCloseTo(-3e-5, 10);
    // Early samples, before the row removed from the comment fixture.
    for (const k of [0, 5, 11]) {
      expect(Math.abs(s.v[k] - V(k) * vs)).toBeLessThan(0.02 * vs);
      expect(Math.abs(s.i![k] - I(k) * is)).toBeLessThan(2e-4);
    }
  });
  it('names channels and units', () => {
    const tds = parseText(read('tektronix_tds.csv'));
    expect(tds.columns.map((c) => [c.name, c.unit])).toEqual([['Time', 's'], ['CH1', 'V'], ['CH2', 'A']]);
    const pico = parseText(read('picoscope.csv'));
    expect(pico.columns.map((c) => c.unit)).toEqual(['ms', 'V', 'mV']);
    const de = parseText(read('picoscope_german.csv'));
    expect(de.columns.map((c) => c.unit)).toEqual(['µs', 'kV', 'mA']);
  });
  it('counts PicoScope over-range markers', () => {
    expect(parseText(read('picoscope.csv')).columns[2].overrange).toBe(1);
  });
  it('maps a four-column file with both current and monitor voltage', () => {
    const t = parseText(read('generic_units.tsv'));
    const { mapping, assumed } = suggestMapping(t);
    expect(assumed.map((a) => a.id)).toEqual(['cm', 'attenuation']);
    expect(t.columns[mapping.v.column].name).toBe('V_applied');
    expect(t.columns[mapping.i!.column].name).toBe('Current');
    expect(t.columns[mapping.m!.column].name).toBe('V_monitor');
    const { signals } = applyMapping(t, { ...mapping, m: { ...mapping.m!, cm_nF: 10 } });
    expect(signals.q![5]).toBeCloseTo(V(5) * 3e-3 * 10e-9, 14);
  });
  it('drops truncated rows, tolerates rounded time stamps and regrids uneven ones', () => {
    const rows = Array.from({ length: 400 }, (_, k) => `${(k * 4e-9).toExponential(2)},${V(k).toFixed(4)},1`);
    const rounded = parseText(rows.join('\n') + '\n1.6e-6,');
    expect(rounded.skippedRows).toBe(1);
    const a = applyMapping(rounded, suggestMapping(rounded).mapping);
    expect(Math.abs(a.signals.dt / 4e-9 - 1)).toBeLessThan(1e-3); // three-digit stamps
    const uneven = parseText(rows.filter((_, k) => k < 100 || k > 160).join('\n'));
    expect(applyMapping(uneven, suggestMapping(uneven).mapping).notes[0]).toMatch(/gap|uneven/);
    const drop = parseText(Array.from({ length: 400 }, (_, k) => `${k * 4},${V(k)},1`).filter((_, k) => k !== 200).join('\n'));
    const d = applyMapping(drop, suggestMapping(drop).mapping);
    expect(d.notes[0]).toMatch(/^1 gap/);
    expect(d.signals.n).toBe(400);
    const jitter = parseText(Array.from({ length: 400 }, (_, k) => `${(k + 6 * Math.sin(k / 40)) * 1e-9},${V(k)},1`).join('\n'));
    expect(applyMapping(jitter, suggestMapping(jitter).mapping).notes[0]).toMatch(/uneven/);
  });
  it('joins files that hold one channel each', () => {
    const load = (name: string) => ({ name, table: parseText(read(name)) });
    const a = load('tds_one_channel_Vapp.csv'), b = load('tds_one_channel_Vcap.csv');
    expect(() => suggestMapping(a.table)).toThrow(/drop both files together/);
    for (const files of [[a, b], [b, a]]) { // the order of selection does not matter
      const one = mergeChannels(files), t = parseText(one.text), { mapping, mode, assumed } = suggestMapping(t);
      expect(one.note).toBeNull();
      expect(mode).toBe('qv');
      expect(t.columns[mapping.v.column].name).toMatch(/Vapp/);
      expect(t.columns[mapping.m!.column].name).toMatch(/Vcap/);
      expect(assumed.map((x) => x.id)).toEqual(['cm']);
      const { signals: s } = applyMapping(t, mapping);
      expect(s.n).toBe(60);
      expect(s.dt).toBeCloseTo(1e-6, 12);
      expect(s.v[7]).toBeCloseTo(1000 * V(7), 1);
      expect(s.q![7]).toBeCloseTo(-3 * Math.cos(2 * Math.PI * 20e3 * 7e-6) * 10e-9, 12);
    }
  });
  it('interpolates joined files with different time stamps and refuses unrelated ones', () => {
    const file = (name: string, n: number, dt: number, t0: number) => ({ name, table: parseText(`Time (s),A (V)\n${Array.from({ length: n }, (_, k) => `${t0 + k * dt},${3e6 * (t0 + k * dt)}`).join('\n')}`) });
    const a = file('volt.csv', 200, 1e-6, 0);
    const one = mergeChannels([a, file('cap.csv', 380, 5e-7, 5e-6)]), t = parseText(one.text);
    expect(one.note).toMatch(/interpolated/);
    for (let k = 0; k < t.rows; k += 17) expect(t.columns[2].data[k]).toBeCloseTo(3e6 * t.columns[0].data[k], 6);
    expect(() => mergeChannels([a, file('late.csv', 200, 1e-6, 1)])).toThrow(/same time span/);
    expect(() => mergeChannels([a, { name: 'two.csv', table: parseText(read('keysight.csv')) }])).toThrow(/2 channels/);
  });
  it('names every value that the file does not state', () => {
    const ids = (text: string) => suggestMapping(parseText(text)).assumed.map((a) => a.id);
    const rows = (unit: number) => Array.from({ length: 50 }, (_, k) => [unit * Math.sin(k / 5), 0.01 * Math.cos(k / 5)]);
    const full = (head: string, amp: number) => `${head}\n${rows(amp).map((r, k) => [k * 1e-7, ...r].join(',')).join('\n')}`;
    expect(ids(full('Time (s),Voltage (V),Current (A)', 5000))).toEqual([]);
    expect(ids(full('Time (s),Voltage (V),Current (V)', 5000))).toEqual(['gain']);
    expect(ids(full('Time (s),Voltage (V),Vm (V)', 5000))).toEqual(['cm']);
    expect(ids(full('Time (s),CH1 (V),CH2 (V)', 5))).toEqual(['channel2', 'attenuation']);
    expect(ids(rows(5000).map((r) => r.join(',')).join('\n'))).toEqual(['dt', 'channel2']);
  });
  it('rejects unusable files with a clear message', () => {
    expect(() => parseText('')).toThrow(/empty/);
    expect(() => parseText('hello\nworld')).toThrow(/numeric/);
    expect(() => parseText('1,2\n3,4')).toThrow(/at least 16/);
  });
});
