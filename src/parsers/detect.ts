import { readColumns, type FormatParser, type Table } from './common';
import { generic } from './generic';
import { keysight } from './keysight';
import { picoscope } from './picoscope';
import { rigol } from './rigol';
import { tektronix } from './tektronix';

export const parsers: FormatParser[] = [tektronix, rigol, keysight, picoscope, generic];

/** Decode bytes, honouring UTF-16 marks and falling back to Windows-1252 for legacy µ signs. */
export function decodeBytes(buffer: ArrayBuffer): string {
  const b = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(buffer);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

export function detectFormat(lines: string[]): FormatParser {
  const head = lines.slice(0, 40);
  return parsers.map((p) => ({ p, s: p.sniff(head) })).reduce((a, b) => (b.s > a.s ? b : a)).p;
}

/** Parse oscilloscope text. `format` forces a preset; otherwise it is detected. */
export function parseText(text: string, format: string = 'auto'): Table {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  while (lines.length && !lines[0].trim()) lines.shift();
  if (!lines.length) throw new Error('The file is empty.');
  const parser = format === 'auto' ? detectFormat(lines) : parsers.find((p) => p.id === format) ?? generic;
  try {
    return readColumns(lines, parser.parse(lines), parser);
  } catch (error) {
    if (format !== 'auto' || parser === generic) throw error;
    return readColumns(lines, generic.parse(lines), generic);
  }
}
