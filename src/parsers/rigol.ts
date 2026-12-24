import { detectDelimiter, findDataStart, isTimeName, normaliseUnit, parseHeaderCell, splitRow, toNumber, type FormatParser } from './common';

/**
 * Rigol. Three families:
 *  - "X,CH1,CH2,Start,Increment" with "Sequence,Volt,Volt,<start>,<inc>" below;
 *  - "CH1V,CH2V,t0 = ..., tInc = ..." with no time column;
 *  - "Time(s),CH1(V),CH2(V)" with an explicit time column.
 */
export const rigol: FormatParser = {
  id: 'rigol',
  label: 'Rigol',
  sniff(head) {
    const [a = '', b = ''] = head;
    if (/^X,.*Start,Increment/i.test(a) && /^Sequence/i.test(b)) return 1;
    if (/tInc\s*=/i.test(a)) return 1;
    if (/^Time\s*\(s\)\s*,\s*CH\d/i.test(a)) return 0.9;
    return 0;
  },
  parse(lines) {
    const { delimiter, decimalComma } = detectDelimiter(lines.slice(0, 40));
    const head = splitRow(lines[0], delimiter), second = splitRow(lines[1] ?? '', delimiter);
    const inline = /t0\s*=\s*([-+\d.eE]+).*tInc\s*=\s*([-+\d.eE]+)/i.exec(lines[0]);
    if (inline) {
      const columns = head.map((h, field) => ({ h, field })).filter(({ h }) => h && !/=/.test(h)).map(({ h, field }) => {
        const m = /^(.*\d)\s*\(?([a-zA-Zµ]+)\)?$/.exec(h);
        return { name: m ? m[1] : h, unit: normaliseUnit(m?.[2] ?? '') || 'V', field };
      });
      const start = 1 + findDataStart(lines.slice(1), delimiter, decimalComma, 1);
      return { delimiter, decimalComma, dataStart: start, columns, dt: toNumber(inline[2]), t0: toNumber(inline[1]), timeColumn: null };
    }
    const si = head.findIndex((h) => /^start$/i.test(h)), ii = head.findIndex((h) => /^increment$/i.test(h));
    if (si > 0 && ii > 0) {
      const columns = head.map((name, field) => ({ name, unit: normaliseUnit(second[field] ?? '') || 'V', field }))
        .filter((c) => c.field > 0 && c.field < si && c.name);
      return { delimiter, decimalComma, dataStart: 2, columns, dt: toNumber(second[ii]), t0: toNumber(second[si]), timeColumn: null };
    }
    const start = findDataStart(lines, delimiter, decimalComma);
    const columns = head.map((h, field) => ({ ...parseHeaderCell(h), field })).filter((c) => c.name).map((c) => ({ ...c, unit: c.unit || (isTimeName(c.name) ? 's' : 'V') }));
    return { delimiter, decimalComma, dataStart: start, columns, dt: null, t0: 0, timeColumn: Math.max(0, columns.findIndex((c) => isTimeName(c.name))) };
  },
};
