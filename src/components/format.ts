/** Fixed significant digits with a true minus sign; plain decimals for everyday magnitudes. */
export function fmt(x: number | null | undefined, digits = 4): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return '–';
  if (x === 0) return '0';
  const a = Math.abs(x);
  const s = a >= 1e6 || a < 1e-4 ? x.toExponential(digits - 1) : a >= 10 ** (digits - 1) ? x.toFixed(0) : x.toPrecision(digits);
  return s.replace('-', '−').replace('e−', 'e−');
}

/** Value and uncertainty rounded together: the uncertainty keeps two significant digits. */
export function fmtPm(x: number, s: number): string {
  if (!Number.isFinite(s) || s <= 0) return fmt(x);
  const d = Math.max(0, Math.min(8, 1 - Math.floor(Math.log10(s))));
  return `${x.toFixed(d).replace('-', '−')} ± ${s.toFixed(d)}`;
}

/** Spread beside its mean: undefined for one value, and rounding noise is shown as zero. */
export function fmtSpread(s: number, mean: number, digits = 2): string {
  return Number.isFinite(s) ? fmt(s < 1e-6 * Math.abs(mean) ? 0 : s, digits) : '–';
}

export const COLORS = {
  voltage: '#1F4E79', current: '#B83227', fit: '#1d242b', reference: '#2A7B6F', cycle: 'rgb(17,19,24)', cycleOpacity: 0.16,
  warn: '#B45309', fail: '#B91C1C',
} as const;
