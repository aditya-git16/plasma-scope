import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Mapping } from '../src/core/mapping';
import { defaultParams, type AnalysisParams } from '../src/core/types';
import { pythonScript } from '../src/export/python';
import { batchCsv, makeRecipe, readRecipe, singleCsv } from '../src/export/recipe';
import { renderSvg, ticks, type PlotSpec } from '../src/export/svg';
import { Engine } from '../src/workers/engine';
import type { FileInfo, Replies } from '../src/workers/protocol';

function open(id: string, extra: Partial<AnalysisParams> = {}) {
  const engine = new Engine();
  const file = engine.handle({ type: 'sample', id }) as FileInfo;
  const params: AnalysisParams = { ...defaultParams, ...file.sample!.params, ...extra };
  const { result } = engine.handle({ type: 'analyze', mapping: file.mapping, params }) as Replies['analyze'];
  const { text } = engine.handle({ type: 'source' }) as Replies['source'];
  return { engine, file, params, result, text };
}

const python = spawnSync('python3', ['-c', 'import numpy; assert hasattr(numpy, "trapezoid")']).status === 0;

function reproduce(file: FileInfo, mapping: Mapping, params: AnalysisParams, result: Replies['analyze']['result'], data: string | Buffer): number {
  const dir = mkdtempSync(join(tmpdir(), 'plasmascope-'));
  writeFileSync(join(dir, 'reproduce.py'), pythonScript(file, mapping, params, result));
  writeFileSync(join(dir, 'data.csv'), data);
  const out = execFileSync('python3', ['reproduce.py', 'data.csv'], { cwd: dir, encoding: 'utf8' });
  return parseFloat(/difference: (\S+)/.exec(out)![1]);
}

describe.skipIf(!python)('exported Python script agrees with the application', () => {
  it.each<[string, Partial<AnalysisParams>]>([
    ['lissajous', {}],
    ['lissajous', { skew_ns: -63.7, subtractMean: true, firstCycle: 3, lastCycle: 9 }],
    ['capacitive', { skew_ns: 41.3 }],
    ['filament', {}],
    ['filament', { skew_ns: 12.34, cCell_pF: 4.9, spikeK: 12, subtractMean: true }],
    ['filament', { window: 'record', freqOverride_kHz: 2 }],
  ])('%s %j', (id, extra) => {
    const { file, params, result, text } = open(id, extra);
    expect(reproduce(file, file.mapping, params, result, text)).toBeLessThan(1e-5);
  }, 60_000);
  it.each(['tektronix_tds.csv', 'rigol_tinc.csv', 'picoscope_german.csv', 'generic_comments.csv'])('fixture %s', (name) => {
    const raw = readFileSync(new URL(`./fixtures/${name}`, import.meta.url)), engine = new Engine();
    const buffer = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;
    const file = engine.handle({ type: 'open', files: [{ name, buffer }], format: 'auto' }) as FileInfo;
    // 60 rows hold 1.2 periods, so whole-cycle analysis takes the short-record path.
    for (const window of ['record', 'cycles'] as const) {
      const params: AnalysisParams = { ...defaultParams, window };
      const { result } = engine.handle({ type: 'analyze', mapping: file.mapping, params }) as Replies['analyze'];
      // The short-record period is a least-squares minimum, located only to about sqrt(machine epsilon).
      expect(reproduce(file, file.mapping, params, result, raw)).toBeLessThan(window === 'record' ? 1e-5 : 1e-4);
    }
  }, 60_000);
});

describe.skipIf(!python)('exported Python script, joined and partial records', () => {
  it('repeats a record joined from one-channel files', () => {
    const engine = new Engine();
    const files = ['Vapp', 'Vcap'].map((c) => { const b = readFileSync(new URL(`./fixtures/tds_one_channel_${c}.csv`, import.meta.url)); return { name: `${c}.csv`, buffer: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer }; });
    const file = engine.handle({ type: 'open', files, format: 'auto' }) as FileInfo;
    expect(file.joined).toBe(true);
    const params: AnalysisParams = { ...defaultParams, mode: 'qv', window: 'record' };
    const { result } = engine.handle({ type: 'analyze', mapping: file.mapping, params }) as Replies['analyze'];
    const { text } = engine.handle({ type: 'source' }) as Replies['source'];
    expect(reproduce(file, file.mapping, params, result, text)).toBeLessThan(1e-5);
  }, 60_000);
  it('repeats the partial-discharging correction', () => {
    const { file, params, result, text } = open('lissajous', { cDielTrue_pF: 55 });
    expect(result.fit!.partial).not.toBeNull();
    expect(reproduce(file, file.mapping, params, result, text)).toBeLessThan(1e-5);
  }, 60_000);
});

describe('recipe and tables', () => {
  it('round-trips every setting', () => {
    const { file, params, result } = open('filament', { skew_ns: 17, tolV_pct: 2.5, edges: null });
    const back = readRecipe(JSON.stringify(makeRecipe(file, file.mapping, params, result)), file.columns.length);
    expect(back).toEqual({ mapping: file.mapping, params, unconfirmed: [] });
  });
  it('carries unconfirmed values into the settings and the table', () => {
    const { file, params, result } = open('lissajous'), open1 = [{ id: 'cm' as const, message: '$C_m$ is set to 10 nF.' }];
    expect(readRecipe(JSON.stringify(makeRecipe(file, file.mapping, params, result, open1)), file.columns.length).unconfirmed).toEqual(['cm']);
    expect(singleCsv(file, result, open1)).toContain('"assumed, not confirmed",Cm is set to 10 nF.');
  });
  it('rejects foreign JSON and mismatched columns', () => {
    const { file, params, result } = open('filament');
    expect(() => readRecipe('{"a":1}', 3)).toThrow(/not a PlasmaScope/);
    expect(() => readRecipe('nope', 3)).toThrow(/valid JSON/);
    expect(() => readRecipe(JSON.stringify(makeRecipe(file, file.mapping, params, result)), 2)).toThrow(/columns/);
  });
  it('writes single-run and batch CSV', () => {
    const { engine, file, params, result } = open('lissajous');
    expect(singleCsv(file, result)).toContain('P_avg_W,');
    const rows = engine.handle({ type: 'series', params }) as Replies['series'];
    expect(rows).toHaveLength(6);
    expect(batchCsv(rows).trim().split('\r\n')).toHaveLength(7);
    const bad = engine.handle({ type: 'batch', files: [{ name: 'x,"1".csv', buffer: new TextEncoder().encode('a,b').buffer as ArrayBuffer }], format: 'auto', mapping: file.mapping, params }) as Replies['batch'];
    expect(bad[0].error).toBeTruthy();
    expect(batchCsv(bad)).toContain('"x,""1"".csv"');
  });
});

describe('SVG', () => {
  it('draws true vector charts with escaped text', () => {
    const spec: PlotSpec = { id: 'a', title: 'A < B', xLabel: 'x', yLabel: 'y', series: [{ kind: 'line', x: [0, 1, 2], y: [1, NaN, 3], color: '#000', label: 's' }] };
    const svg = renderSvg([spec, spec], 400, 600);
    expect(svg).toContain('A &lt; B');
    expect(svg).not.toMatch(/NaN|undefined|<image/);
    expect(svg.match(/<clipPath/g)).toHaveLength(2);
  });
  it('picks round ticks', () => {
    expect(ticks(-8.3, 8.3, 9)).toEqual([-8, -6, -4, -2, 0, 2, 4, 6, 8]);
  });
});
