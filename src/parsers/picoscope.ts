import { detectDelimiter, findDataStart, normaliseUnit, splitRow, type FormatParser } from './common';

/** PicoScope: column names, then a row of units in parentheses, a blank line, then data. */
export const picoscope: FormatParser = {
  id: 'picoscope',
  label: 'PicoScope',
  sniff(head) {
    const units = head.slice(1, 4).some((l) => /^"?\((s|ms|us|µs|μs|ns)\)"?\s*[,;\t]\s*"?\([^)]+\)/i.test(l.trim()));
    return units && /^"?time/i.test(head[0] ?? '') ? 1 : units ? 0.7 : 0;
  },
  parse(lines) {
    const { delimiter, decimalComma } = detectDelimiter(lines.slice(0, 40));
    const u = lines.findIndex((l) => /^\s*"?\(/.test(l));
    const names = splitRow(lines[u - 1] ?? '', delimiter), units = splitRow(lines[u], delimiter);
    const columns = units.map((unit, field) => ({ name: names[field] || (field ? `Channel ${String.fromCharCode(64 + field)}` : 'Time'), unit: normaliseUnit(unit), field }));
    return { delimiter, decimalComma, dataStart: findDataStart(lines, delimiter, decimalComma), columns, dt: null, t0: 0, timeColumn: 0 };
  },
};
