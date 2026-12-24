import { decimate, evaluate, prepare, type Prepared, type Traces } from '../core/analysis';
import { applyMapping, suggestMapping, type Assumption, type Mapped, type Mapping } from '../core/mapping';
import { makeSample, sampleSeries } from '../core/samples';
import type { AnalysisParams } from '../core/types';
import type { Table } from '../parsers/common';
import { decodeBytes, parseText } from '../parsers/detect';
import { mergeChannels } from '../parsers/merge';
import type { BatchRow, FileInfo, Replies, Request } from './protocol';

/** Holds the open record and caches each analysis stage. No DOM or worker globals, so tests can use it. */
export class Engine {
  private text = '';
  private name = '';
  private joined: Assumption[] | null = null;
  private table: Table | null = null;
  private mapped: { key: string; value: Mapped } | null = null;
  private prepared: { key: string; value: Prepared } | null = null;
  private traces: Traces | null = null;

  private load(name: string, text: string, format: string, sample: FileInfo['sample'], mapping?: Mapping, joined: Assumption[] | null = null): FileInfo {
    const table = parseText(text, format), guess = suggestMapping(table);
    this.joined = joined;
    Object.assign(this, { text, name, table, mapped: null, prepared: null, traces: null });
    return {
      name, format: table.format, formatLabel: table.formatLabel, rows: table.rows, metaDt: table.dt, metaT0: table.t0, preview: table.preview, source: table.source, sample,
      columns: table.columns.map(({ name: n, unit, data }) => {
        let min = Infinity, max = -Infinity;
        for (const x of data) { if (x < min) min = x; if (x > max) max = x; }
        return { name: n, unit, min, max };
      }),
      mapping: mapping ?? guess.mapping, mode: sample?.params.mode ?? guess.mode, assumed: mapping ? [] : [...(joined ?? []), ...guess.assumed], joined: joined !== null,
    };
  }

  private analyze(mapping: Mapping, params: AnalysisParams): Replies['analyze'] {
    if (!this.table) throw new Error('No file is open.');
    const start = performance.now(), mk = JSON.stringify(mapping);
    if (this.mapped?.key !== mk) {
      this.mapped = { key: mk, value: applyMapping(this.table, mapping) };
      this.prepared = null;
    }
    const pk = JSON.stringify({ ...params, skew_ns: 0 }), m = this.mapped.value;
    if (this.prepared?.key !== pk) this.prepared = { key: pk, value: prepare(m.signals, params, m.overrange) };
    const p = this.prepared.value, { result, traces } = evaluate(p, params.skew_ns);
    this.traces = traces;
    const s = m.signals;
    return {
      result: { ...result, notes: [...m.notes, ...result.notes] },
      span: [s.t0, s.t0 + (s.n - 1) * s.dt], elapsed_ms: performance.now() - start,
    };
  }

  private batchRow(name: string, text: string, format: string, mapping: Mapping, params: AnalysisParams): BatchRow {
    try {
      const m = applyMapping(parseText(text, format), mapping);
      // Cycle ranges and hand-placed edge windows belong to one record, so each run uses its own.
      const own = { ...params, firstCycle: null, lastCycle: null, edges: null };
      const { result: r } = evaluate(prepare(m.signals, own, m.overrange), params.skew_ns);
      const flagged = r.checks.filter((c) => c.status === 'warn' || c.status === 'fail');
      return {
        name, error: null, vRms: r.vRms, frequency: r.frequency, power: r.power, sigma: r.budget.sigma, energy: r.energy,
        cCell: r.fit?.cCell ?? NaN, cDiel: r.fit?.cDiel ?? NaN, ub: r.fit?.ub ?? NaN, resolved: r.fit?.resolved ?? false,
        warnings: flagged.length, flagged, loop: r.loop.mean,
      };
    } catch (e) {
      return {
        name, error: (e as Error).message, vRms: NaN, frequency: NaN, power: NaN, sigma: NaN, energy: NaN, cCell: NaN, cDiel: NaN,
        ub: NaN, resolved: false, warnings: 0, flagged: [], loop: { v: new Float64Array(), q: new Float64Array() },
      };
    }
  }

  handle(r: Request): Replies[keyof Replies] {
    switch (r.type) {
      case 'open': {
        const files = r.files.map((f) => ({ name: f.name, text: decodeBytes(f.buffer) }));
        if (files.length === 1) return this.load(files[0].name, files[0].text, r.format, null);
        const one = mergeChannels(files.map((f) => ({ name: f.name, table: parseText(f.text, r.format) })));
        return this.load(one.name, one.text, 'auto', null, undefined, one.note ? [{ id: 'joined', message: one.note }] : []);
      }
      case 'reparse': return this.load(this.name, this.text, r.format, null, undefined, this.joined);
      case 'sample': {
        const s = makeSample(r.id);
        return this.load(s.filename, s.text, 'auto', { id: s.id, description: s.description, truth: s.truth, params: s.params }, s.mapping);
      }
      case 'analyze': return this.analyze(r.mapping, r.params);
      case 'view':
        if (!this.traces || !this.mapped) throw new Error('No analysis yet.');
        return decimate(this.mapped.value.signals, this.traces, r.ids, r.from, r.to, r.buckets);
      case 'batch': return r.files.map((f) => this.batchRow(f.name, decodeBytes(f.buffer), r.format, r.mapping, r.params));
      case 'series': {
        const { mapping } = makeSample('lissajous');
        return sampleSeries().map((f) => this.batchRow(f.filename, f.text, 'auto', mapping, { ...r.params, mode: 'qv', skew_ns: 0 }));
      }
      case 'source': return { name: this.name, text: this.text };
    }
  }
}
