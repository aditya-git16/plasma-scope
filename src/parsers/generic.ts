import { detectDelimiter, findDataStart, isNumeric, isTimeName, normaliseUnit, parseHeaderCell, splitRow, toNumber, type FormatParser } from './common';

/** Any delimited numeric table, with optional comment, header and unit rows. */
export const generic: FormatParser = {
  id: 'generic',
  label: 'Generic CSV / TSV',
  sniff: () => 0.1,
  parse(lines) {
    const uncomment = (l: string) => l.replace(/^\s*[#%]+\s*/, '');
    const isComment = (l: string) => /^\s*[#%]/.test(l);
    const probe = lines.slice(0, 500).filter((l) => !isComment(l));
    const { delimiter, decimalComma } = detectDelimiter(probe.slice(0, 200));
    const start = findDataStart(lines, delimiter, decimalComma);
    const count = splitRow(lines[start], delimiter).filter((x) => x !== '').length;
    // Text rows directly above the data: names, optionally followed by units.
    const above = lines.slice(0, start).filter((l) => l.trim())
      .map((l) => splitRow(uncomment(l), isComment(l) && !l.includes(delimiter) ? ',' : delimiter))
      .filter((p) => p.length >= count && !p.every((x) => isNumeric(x, decimalComma)));
    let names: string[] = [], units: string[] = [];
    const last = above[above.length - 1];
    if (last) {
      const isUnits = last.slice(0, count).every((x) => normaliseUnit(x) !== '') && !last.slice(0, count).some((x) => /^t$/i.test(x));
      if (isUnits) { units = last.map(normaliseUnit); names = above[above.length - 2] ?? []; }
      else names = last;
    }
    const columns = Array.from({ length: count }, (_, field) => {
      const h = parseHeaderCell(names[field] ?? '');
      return { name: h.name || `Column ${field + 1}`, unit: units[field] || h.unit, field };
    });
    let timeColumn: number | null = columns.findIndex((c) => isTimeName(c.name) || /^(s|ms|µs|ns)$/.test(c.unit));
    if (timeColumn < 0) {
      // Otherwise the first rising column is time. Rounded stamps may repeat.
      const rows = lines.slice(start, start + 200).filter((l) => l.trim()).map((l) => splitRow(l, delimiter));
      timeColumn = columns.findIndex((_, c) => {
        const steps = rows.slice(1).map((r, k) => toNumber(r[c], decimalComma) - toNumber(rows[k][c], decimalComma));
        return steps.every((h) => h >= 0) && steps.filter((h) => h > 0).length > steps.length / 3;
      });
    }
    return { delimiter, decimalComma, dataStart: start, columns, dt: null, t0: 0, timeColumn: timeColumn < 0 ? null : timeColumn };
  },
};
