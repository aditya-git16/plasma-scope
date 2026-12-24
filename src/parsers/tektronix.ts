import { detectDelimiter, findDataStart, isNumeric, isTimeName, normaliseUnit, parseHeaderCell, splitRow, toNumber, type FormatParser } from './common';

/**
 * Tektronix. Two families:
 *  - TDS/TPS: metadata label and value sit in the leading fields of the first
 *    rows, with the samples in the trailing fields of every row.
 *  - MSO/DPO/MDO: a metadata block, then a "TIME,CH1,CH2" header.
 */
export const tektronix: FormatParser = {
  id: 'tektronix',
  label: 'Tektronix',
  sniff(head) {
    const text = head.join('\n');
    const keys = ['Record Length', 'Sample Interval', 'Trigger Point', 'Vertical Units', 'Horizontal Units', 'Horizontal Scale', 'Firmware Version', 'Waveform Type', 'Probe Attenuation'];
    const hits = keys.filter((k) => text.includes(k)).length;
    return hits >= 2 ? 0.95 : hits ? 0.6 : 0;
  },
  parse(lines) {
    const { delimiter, decimalComma } = detectDelimiter(lines.slice(0, 400));
    const headerRow = lines.slice(0, 100).findIndex((l) => {
      const p = splitRow(l, delimiter);
      return isTimeName(p[0]) && p.length > 1 && p.slice(1).some((x) => x && !isNumeric(x));
    });
    const meta = (label: string) => {
      for (const l of lines.slice(0, 60)) {
        const p = splitRow(l, delimiter);
        if (p[0]?.replace(/^"|"$/g, '').startsWith(label)) return p.slice(1).filter((x) => x !== '');
      }
      return [];
    };
    if (headerRow >= 0) {
      const names = splitRow(lines[headerRow], delimiter).map(parseHeaderCell);
      const units = meta('Vertical Units').map(normaliseUnit);
      const start = headerRow + 1 + findDataStart(lines.slice(headerRow + 1), delimiter, decimalComma);
      const columns = names.map((c, field) => ({ ...c, unit: c.unit || (field === 0 ? 's' : units[field - 1] ?? units[0] ?? 'V'), field })).filter((c) => c.name);
      return { delimiter, decimalComma, dataStart: start, columns, dt: null, t0: 0, timeColumn: 0 };
    }
    // Trailing layout: take the fields that stay numeric below the metadata.
    const probe = lines.slice(20, 60).filter((l) => l.trim()).map((l) => splitRow(l, delimiter));
    if (!probe.length) throw new Error('The Tektronix file has metadata but no samples.');
    const width = Math.max(...probe.map((p) => p.length)), fields: number[] = [];
    for (let f = 0; f < width; f++) if (probe.every((p) => isNumeric(p[f] ?? '', decimalComma))) fields.push(f);
    const source = meta('Source'), units = meta('Vertical Units').map(normaliseUnit);
    const xUnit = normaliseUnit(meta('Horizontal Units')[0] ?? '') || 's';
    if (fields.length === 1) {
      const dt = toNumber(meta('Sample Interval')[0] ?? '', decimalComma);
      return {
        delimiter, decimalComma, dataStart: 0, dt: Number.isFinite(dt) ? dt : null, t0: 0, timeColumn: null,
        columns: [{ name: source[0] ?? 'CH1', unit: units[0] || 'V', field: fields[0] }],
      };
    }
    const columns = fields.map((field, k) => k === 0
      ? { name: 'Time', unit: xUnit, field }
      : { name: source[k - 1] && !isNumeric(source[k - 1]) ? source[k - 1] : `CH${k}`, unit: units[k - 1] || 'V', field });
    return { delimiter, decimalComma, dataStart: 0, columns, dt: null, t0: 0, timeColumn: 0 };
  },
};
