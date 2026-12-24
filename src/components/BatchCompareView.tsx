import { useMemo, useRef, useState } from 'react';
import { plainMessage } from '../core/diagnostics';
import { batchCsv } from '../export/recipe';
import { download } from '../export/download';
import type { PlotSpec } from '../export/svg';
import { ask } from '../workers/client';
import type { BatchRow } from '../workers/protocol';
import { COLORS, fmt } from './format';
import { M } from './math';
import type { Workbench } from './useWorkbench';
import { XYChart } from './XYChart';

/** Light to dark navy: one hue ordered by voltage, since runs are an ordered set. */
function shade(k: number, n: number): string {
  const t = n > 1 ? k / (n - 1) : 1, mix = (a: number, b: number) => Math.round(a + (b - a) * t);
  return `rgb(${mix(158, 18)},${mix(186, 50)},${mix(212, 82)})`;
}

export interface BatchState { rows: BatchRow[]; setRows: (r: BatchRow[]) => void }

export function BatchCompareView({ bench, rows, setRows }: { bench: Workbench } & BatchState) {
  const input = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const { file, mapping, params } = bench;
  const run = async (job: () => Promise<BatchRow[]>) => {
    setBusy(true); setError(null);
    try { setRows(await job()); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const add = (list: FileList | File[] | null) => {
    const files = [...(list ?? [])];
    if (!files.length || !mapping) return;
    if (files.length < 2 || files.length > 25) { setError(`Choose 2 to 25 files. You chose ${files.length}.`); return; }
    void run(async () => {
      const data = await Promise.all(files.map(async (f) => ({ name: f.name, buffer: await f.arrayBuffer() })));
      return ask({ type: 'batch', files: data, format: file && !file.sample ? file.format : 'auto', mapping, params }, data.map((d) => d.buffer));
    });
  };
  const good = useMemo(() => rows.filter((r) => !r.error).sort((a, b) => a.vRms - b.vRms), [rows]);
  const loops = useMemo((): PlotSpec => ({
    id: 'batch-loops', title: 'Averaged loops', xLabel: '$V\\;(\\mathrm{kV})$', yLabel: '$Q\\;(\\mathrm{nC})$',
    series: good.map((r, k) => ({
      kind: 'line', x: [...r.loop.v, r.loop.v[0]].map((x) => x / 1e3), y: [...r.loop.q, r.loop.q[0]].map((x) => x * 1e9), color: shade(k, good.length), width: 1.5,
      label: k === 0 || k === good.length - 1 ? `${fmt(r.vRms / 1e3, 3)} kV` : undefined,
    })),
  }), [good]);
  const power = useMemo((): PlotSpec => ({
    id: 'batch-power', title: 'Average power against voltage', xLabel: '$V_\\mathrm{rms}\\;(\\mathrm{kV})$', yLabel: '$P\\;(\\mathrm{W})$',
    series: [
      { kind: 'errorbars', x: good.map((r) => r.vRms / 1e3), y: good.map((r) => r.power), err: good.map((r) => r.sigma), color: COLORS.fit },
      { kind: 'dots', x: good.map((r) => r.vRms / 1e3), y: good.map((r) => r.power), color: COLORS.current, radius: 4, label: '$P\\pm\\sigma_P$' },
    ],
  }), [good]);
  return (
    <div className="batch-view">
      <div className="batch-bar">
        <button
          type="button" className="open" disabled={busy || !mapping} onClick={() => input.current!.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); e.stopPropagation(); add(e.dataTransfer.files); }}
        >{busy ? 'Analysing…' : 'Drop 2 to 25 CSV files, or browse'}</button>
        <input ref={input} id="batch-input" type="file" multiple hidden accept=".csv,.tsv,.txt,.dat" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
        <button type="button" className="control" disabled={busy} onClick={() => void run(() => ask({ type: 'series', params }))}>Simulated voltage series</button>
        <button type="button" className="control" disabled={!rows.length} onClick={() => download(batchCsv(rows), 'plasmascope_runs.csv', 'text/csv')}>Save table</button>
        <button type="button" className="control" disabled={!rows.length} onClick={() => setRows([])}>Clear</button>
      </div>
      {!rows.length && <p className="note">Every file is read with the channels, skew and tolerances set on the left{file ? ` for ${file.name}` : ''}.</p>}
      {error && <p className="note fail">{error}</p>}
      {rows.length > 0 && (
        <>
          <div className="batch-table">
            <table className="data">
              <thead>
                <tr><th>File</th>{['V_\\mathrm{rms}', 'f', 'P\\pm\\sigma_P', 'E', 'C_\\mathrm{cell}', '\\zeta_\\mathrm{diel}', 'U_b'].map((x) => <th key={x}><M>{x}</M></th>)}<th>To review</th></tr>
                <tr className="unit-row"><th />{['kV', 'kHz', 'W', 'mJ', 'pF', 'pF', 'kV'].map((x, k) => <th key={k}>{x}</th>)}<th /></tr>
              </thead>
              <tbody>
                {rows.map((r) => r.error
                  ? <tr key={r.name}><td>{r.name}</td><td colSpan={8} className="fail">{r.error}</td></tr>
                  : (
                    <tr key={r.name}>
                      <td>{r.name}</td><td>{fmt(r.vRms / 1e3)}</td><td>{fmt(r.frequency / 1e3, 5)}</td>
                      <td>{fmt(r.power)} ± {fmt(r.sigma, 2)}</td><td>{fmt(r.energy * 1e3)}</td>
                      <td>{r.resolved ? fmt(r.cCell * 1e12) : '–'}</td><td>{r.resolved ? fmt(r.cDiel * 1e12) : '–'}</td><td>{r.resolved ? fmt(r.ub / 1e3) : '–'}</td>
                      <td title={r.flagged.map((c) => `${c.title}: ${plainMessage(c.message)}`).join('\n')}>{r.warnings ? `${r.warnings}: ${r.flagged.map((c) => c.title).join(', ')}` : '0'}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {good.length > 0 && <div className="batch-charts"><XYChart spec={loops} /><XYChart spec={power} /></div>}
        </>
      )}
    </div>
  );
}
