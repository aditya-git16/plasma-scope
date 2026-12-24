export interface ColumnInfo {
  name: string;
  /** Normalised unit such as 's', 'mV', 'A'; empty if the file gives none. */
  unit: string;
}

/** Where the numbers are. Produced by a format parser, consumed by readColumns. */
export interface Layout {
  delimiter: string;
  decimalComma: boolean;
  /** Line index of the first data row. */
  dataStart: number;
  /** Field index and description of each data column. */
  columns: (ColumnInfo & { field: number })[];
  /** Uniform time base from metadata (s), if the file has no real time column. */
  dt: number | null;
  t0: number;
  /** Index into columns of the time column, or null. */
  timeColumn: number | null;
}

export interface FormatParser {
  id: string;
  label: string;
  /** Confidence 0..1 from the first lines of the file. */
  sniff(head: string[]): number;
  parse(lines: string[]): Layout;
}

export interface Table {
  format: string;
  formatLabel: string;
  columns: (ColumnInfo & { data: Float64Array; overrange: number })[];
  rows: number;
  dt: number | null;
  t0: number;
  timeColumn: number | null;
  skippedRows: number;
  preview: string[];
  /** How to find the numbers again, for the exported script. Line numbers ignore leading blank lines. */
  source: { delimiter: string; decimalComma: boolean; dataStart: number; fields: number[] };
}

export function splitRow(line: string, delimiter: string): string[] {
  const parts = delimiter === ' ' ? line.trim().split(/\s+/) : line.split(delimiter);
  return parts.map((p) => p.trim().replace(/^"(.*)"$/, '$1').trim());
}

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const INFINITE = /^([+-]?)(∞|inf|infinity)$/i;

export function toNumber(s: string, decimalComma = false): number {
  const t = decimalComma ? s.replace(',', '.') : s;
  if (NUMBER.test(t)) return Number(t);
  const m = INFINITE.exec(t);
  return m ? (m[1] === '-' ? -Infinity : Infinity) : NaN;
}

export const isNumeric = (s: string, decimalComma = false) => !Number.isNaN(toNumber(s, decimalComma));

/** Pick the delimiter that splits the data rows most consistently. */
export function detectDelimiter(lines: string[]): { delimiter: string; decimalComma: boolean } {
  const sample = lines.filter((l) => l.trim()).slice(-20);
  const options: [string, boolean][] = [['\t', false], ['\t', true], [';', false], [';', true], [',', false], [' ', false]];
  let best = { delimiter: ',', decimalComma: false }, bestScore = 0;
  for (const [delimiter, decimalComma] of options) {
    const counts = sample.map((l) => {
      const parts = splitRow(l, delimiter).filter((p) => p !== '');
      return parts.length > 0 && parts.every((p) => isNumeric(p, decimalComma)) ? parts.length : 0;
    });
    const rows = counts.filter((c) => c >= 2).length;
    if (rows > bestScore) { bestScore = rows; best = { delimiter, decimalComma }; }
  }
  if (!bestScore) {
    // Rows that carry text next to the numbers (old Tektronix files): use the commonest separator.
    const joined = sample.join('\n');
    for (const d of ['\t', ';', ',']) if (joined.includes(d)) return { delimiter: d, decimalComma: d === ';' && !joined.includes('.') };
  }
  return best;
}

const UNITS: Record<string, string> = {
  s: 's', sec: 's', second: 's', seconds: 's', ms: 'ms', us: 'µs', µs: 'µs', μs: 'µs', ns: 'ns',
  v: 'V', volt: 'V', volts: 'V', kv: 'kV', mv: 'mV', a: 'A', amp: 'A', amps: 'A', ampere: 'A', ma: 'mA', ua: 'µA', µa: 'µA', μa: 'µA',
};
export const normaliseUnit = (u: string): string => UNITS[u.trim().replace(/^[([]|[)\]]$/g, '').trim().toLowerCase()] ?? '';

/** Split "Voltage (kV)", "V [V]" or "I_mA" into a name and a unit. */
export function parseHeaderCell(cell: string): ColumnInfo {
  const m = /^(.*?)[\s_]*[([]([^)\]]+)[)\]]\s*$/.exec(cell);
  if (m && normaliseUnit(m[2])) return { name: m[1].trim() || cell, unit: normaliseUnit(m[2]) };
  const u = /^(.+)[_/]([a-zµμ]+)$/i.exec(cell);
  if (u && normaliseUnit(u[2])) return { name: u[1].trim(), unit: normaliseUnit(u[2]) };
  return { name: cell, unit: '' };
}

export const isTimeName = (s: string) => /^(time|t|x-axis|second|seconds|zeit)\b/i.test(s.trim());

/** First row from which several consecutive rows hold the same number (>= 2) of numeric fields. */
export function findDataStart(lines: string[], delimiter: string, decimalComma: boolean, min = 2): number {
  const width = (l: string | undefined) => {
    if (l === undefined || !l.trim()) return 0;
    const parts = splitRow(l, delimiter).filter((p) => p !== '');
    return parts.every((p) => isNumeric(p, decimalComma)) ? parts.length : 0;
  };
  for (let k = 0; k < Math.min(lines.length, 500); k++) {
    const w = width(lines[k]);
    if (w >= min && [1, 2, 3].every((j) => k + j >= lines.length || !lines[k + j].trim() || width(lines[k + j]) === w)) return k;
  }
  throw new Error('No numeric data rows were found in this file.');
}

/** Read the numeric columns described by a layout. Rows with a missing value are skipped. */
export function readColumns(lines: string[], layout: Layout, parser: { id: string; label: string }): Table {
  const { delimiter, decimalComma, columns, dataStart } = layout, m = columns.length;
  const max = lines.length - dataStart;
  const data = columns.map(() => new Float64Array(max)), row = new Float64Array(m);
  const over = columns.map(() => 0);
  let n = 0, skipped = 0;
  for (let k = dataStart; k < lines.length; k++) {
    const line = lines[k];
    if (!line || !line.trim()) continue;
    const parts = delimiter === ' ' ? line.trim().split(/\s+/) : line.split(delimiter);
    let ok = true;
    for (let c = 0; c < m; c++) {
      let s = parts[columns[c].field];
      if (s === undefined) { ok = false; break; }
      if (decimalComma) s = s.replace(',', '.');
      let x = Number(s);
      if (x !== x || s.trim() === '') x = toNumber(s.trim().replace(/"/g, ''));
      if (x !== x) { ok = false; break; }
      row[c] = x;
    }
    if (!ok) { skipped++; continue; }
    for (let c = 0; c < m; c++) data[c][n] = row[c];
    n++;
  }
  if (n < 16) throw new Error(`Only ${n} complete data rows were found; at least 16 are needed.`);
  const out = columns.map((c, k) => {
    const d = data[k].slice(0, n);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) if (Number.isFinite(d[i])) { if (d[i] < lo) lo = d[i]; if (d[i] > hi) hi = d[i]; }
    // Over-range markers become the largest finite reading and are counted.
    for (let i = 0; i < n; i++) if (!Number.isFinite(d[i])) { d[i] = d[i] > 0 ? hi : lo; over[k]++; }
    return { name: c.name, unit: c.unit, data: d, overrange: over[k] };
  });
  return {
    format: parser.id, formatLabel: parser.label, columns: out, rows: n, dt: layout.dt, t0: layout.t0,
    timeColumn: layout.timeColumn, skippedRows: skipped, preview: lines.slice(0, dataStart + 3).slice(0, 24),
    source: { delimiter, decimalComma, dataStart, fields: columns.map((c) => c.field) },
  };
}
