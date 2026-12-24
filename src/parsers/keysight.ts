import { detectDelimiter, findDataStart, normaliseUnit, splitRow, type FormatParser } from './common';

/** Keysight / Agilent InfiniiVision: "x-axis,1,2" then "second,Volt,Volt". */
export const keysight: FormatParser = {
  id: 'keysight',
  label: 'Keysight / Agilent',
  sniff: (head) => (/^"?x-axis/i.test(head[0] ?? '') ? 1 : 0),
  parse(lines) {
    const { delimiter, decimalComma } = detectDelimiter(lines.slice(0, 40));
    const names = splitRow(lines[0], delimiter), units = splitRow(lines[1], delimiter);
    const columns = names.map((name, field) => ({
      name: field === 0 ? 'Time' : /^\d+$/.test(name) ? `CH${name}` : name,
      unit: normaliseUnit(units[field] ?? '') || (field === 0 ? 's' : 'V'),
      field,
    })).filter((c) => c.name);
    return { delimiter, decimalComma, dataStart: findDataStart(lines, delimiter, decimalComma), columns, dt: null, t0: 0, timeColumn: 0 };
  },
};
