import type { Result } from '../core/analysis';
import type { Mapping } from '../core/mapping';
import type { AnalysisParams } from '../core/types';
import type { FileInfo } from '../workers/protocol';
import { summary } from './recipe';
import template from './reproduce.py?raw';

/** JSON literal as a Python expression. JSON strings are valid Python strings. */
const py = (x: unknown) => `json.loads(r'''${JSON.stringify(x, null, 1).replace(/'/g, '\\u0027')}''')`;

/** Standalone numpy script that repeats the analysis from the raw file. */
export function pythonScript(file: FileInfo, mapping: Mapping, params: AnalysisParams, r: Result): string {
  const setup = {
    file: file.name, source: file.source, time_base: { dt: file.metaDt, t0: file.metaT0 }, mapping, params,
    edge_windows_V: r.fit ? Object.fromEntries(r.fit.edges.map((e) => [e.id, e.window])) : null,
  };
  return template.replace('SETUP = {}', () => `SETUP = ${py(setup)}`).replace('EXPECTED = {}', () => `EXPECTED = ${py(summary(r))}`);
}
