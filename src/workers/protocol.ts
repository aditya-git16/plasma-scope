import type { Result, TraceId, WaveView } from '../core/analysis';
import type { Check } from '../core/diagnostics';
import type { Assumption, Mapping } from '../core/mapping';
import type { AnalysisParams, Mode } from '../core/types';
import type { Table } from '../parsers/common';

export interface FileInfo {
  name: string;
  formatLabel: string;
  format: string;
  rows: number;
  columns: { name: string; unit: string; min: number; max: number }[];
  /** Uniform time base from the metadata (s), if any. */
  metaDt: number | null;
  metaT0: number;
  preview: string[];
  source: Table['source'];
  mapping: Mapping;
  mode: Mode;
  /** Values the analysis needs but the file does not state. */
  assumed: Assumption[];
  /** True when the record was joined from files with one channel each. */
  joined: boolean;
  /** Set for bundled samples only. */
  sample: { id: string; description: string; truth: string; params: Partial<AnalysisParams> } | null;
}

export interface BatchRow {
  name: string;
  error: string | null;
  vRms: number; frequency: number; power: number; sigma: number; energy: number;
  cCell: number; cDiel: number; ub: number; resolved: boolean;
  warnings: number;
  flagged: Check[];
  loop: { v: Float64Array; q: Float64Array };
}

export type Request =
  | { type: 'open'; files: { name: string; buffer: ArrayBuffer }[]; format: string }
  | { type: 'reparse'; format: string }
  | { type: 'sample'; id: string }
  | { type: 'analyze'; mapping: Mapping; params: AnalysisParams }
  | { type: 'view'; from: number; to: number; buckets: number; ids: TraceId[] }
  | { type: 'batch'; files: { name: string; buffer: ArrayBuffer }[]; format: string; mapping: Mapping; params: AnalysisParams }
  | { type: 'series'; params: AnalysisParams }
  | { type: 'source' };

export interface Replies {
  open: FileInfo;
  reparse: FileInfo;
  sample: FileInfo;
  analyze: { result: Result; span: [number, number]; elapsed_ms: number };
  view: WaveView;
  batch: BatchRow[];
  series: BatchRow[];
  source: { name: string; text: string };
}
