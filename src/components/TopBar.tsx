import { useEffect, useRef, useState, type ReactNode } from 'react';
import { sampleList } from '../core/samples';
import { download, figurePng, figureSvg, type Figure } from '../export/download';
import { pythonScript } from '../export/python';
import { batchCsv, makeRecipe, readRecipe, singleCsv } from '../export/recipe';
import { ask } from '../workers/client';
import type { BatchRow } from '../workers/protocol';
import { currentFigures } from './figures';
import { Chevron, Prose } from './math';
import type { ViewId, Workbench } from './useWorkbench';

/** Button with a sheet below it that closes on Escape or an outside click. */
function Sheet({ label, className, children, onOpen }: { label: ReactNode; className: string; children: (close: () => void) => ReactNode; onOpen?: () => void }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current!.contains(e.target as Node)) setOpen(false); };
    addEventListener('pointerdown', away); addEventListener('keydown', away);
    return () => { removeEventListener('pointerdown', away); removeEventListener('keydown', away); };
  }, [open]);
  return (
    <div className={`chooser ${className}`} ref={box}>
      <button type="button" className="control" aria-expanded={open} onClick={() => { if (!open) onOpen?.(); setOpen(!open); }}>{label}<Chevron /></button>
      {open && <div className="sheet">{children(() => setOpen(false))}</div>}
    </div>
  );
}

function Records({ bench }: { bench: Workbench }) {
  const input = useRef<HTMLInputElement>(null), { file } = bench;
  const current = sampleList.find((s) => s.id === file?.sample?.id);
  return (
    <>
      <Sheet className="records" label={<><span className="label">{current || !file ? 'Simulated' : 'File'}</span><span className="chosen">{current?.name ?? file?.name ?? 'Loading'}</span></>}>
        {(close) => (
          <>
            <button type="button" className="row" onClick={() => { close(); input.current!.click(); }}><b>Open CSV files</b><small>Tektronix, Rigol, Keysight, PicoScope or any numeric table. If each channel is a separate file, select them together. Files stay on this computer.</small></button>
            <h3>Simulated records</h3>
            {sampleList.map((s) => (
              <button key={s.id} type="button" className="row" aria-current={s.id === current?.id || undefined} onClick={() => { close(); void bench.openSample(s.id); }}>
                <b>{s.name}</b><small><Prose>{s.note}</Prose></small>
              </button>
            ))}
          </>
        )}
      </Sheet>
      <input ref={input} type="file" multiple accept=".csv,.tsv,.txt,.dat" hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; if (f.length) void bench.openFiles(f); e.target.value = ''; }} />
    </>
  );
}

function Export({ bench, view, batch, onError }: { bench: Workbench; view: ViewId; batch: BatchRow[]; onError: (m: string | null) => void }) {
  const [figures, setFigures] = useState<Figure[]>([]), recipe = useRef<HTMLInputElement>(null);
  const { file, mapping, params, result } = bench, ready = !!(file && mapping && result), multi = view === 'batch';
  const stem = (file?.name ?? 'plasmascope').replace(/\.[^.]*$/, ''), figureStem = multi ? 'plasmascope' : stem;
  const run = (job: () => void | Promise<void>) => { onError(null); void Promise.resolve().then(job).catch((e: Error) => onError(e.message)); };
  return (
    <>
      <Sheet className="exports" label="Export" onOpen={() => setFigures(currentFigures())}>
        {(close) => {
          const act = (job: () => void | Promise<void>) => () => { close(); run(job); };
          return (
            <>
              <h3>Charts</h3>
              {figures.length === 0 && <p className="note">No chart is shown.</p>}
              {figures.map((f) => (
                <div className="pair-row" key={f.id}>
                  <span><Prose>{f.title}</Prose></span>
                  <button type="button" onClick={act(() => download(figureSvg(f), `${figureStem}_${f.id}.svg`, 'image/svg+xml'))}>SVG</button>
                  <button type="button" onClick={act(async () => download(await figurePng(f), `${figureStem}_${f.id}.png`))}>PNG</button>
                </div>
              ))}
              <h3>Data and method</h3>
              {multi
                ? <button type="button" className="row" disabled={!batch.length} onClick={act(() => download(batchCsv(batch), 'plasmascope_runs.csv', 'text/csv'))}>Table of runs, CSV</button>
                : <button type="button" className="row" disabled={!ready} onClick={act(() => download(singleCsv(file!, result!, bench.unconfirmed), `${stem}_summary.csv`, 'text/csv'))}>Results, CSV</button>}
              <button type="button" className="row" disabled={!ready} onClick={act(() => download(pythonScript(file!, mapping!, params, result!), `${stem}_reproduce.py`, 'text/x-python'))}>Python script that repeats the analysis</button>
              <button type="button" className="row" disabled={!ready} onClick={act(() => download(JSON.stringify(makeRecipe(file!, mapping!, params, result!, bench.unconfirmed), null, 2), `${stem}_recipe.json`, 'application/json'))}>Settings, JSON</button>
              {(file?.sample || file?.joined) && <button type="button" className="row" onClick={act(async () => { const s = await ask({ type: 'source' }); download(s.text, s.name, 'text/csv'); })}>{file.sample ? 'Simulated record' : 'Joined channels'}, CSV</button>}
              <h3>Restore</h3>
              <button type="button" className="row" disabled={!file} onClick={() => { close(); recipe.current!.click(); }}>Apply saved settings to this record</button>
            </>
          );
        }}
      </Sheet>
      <input ref={recipe} id="recipe-input" type="file" accept=".json" hidden onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (f) run(async () => { const r = readRecipe(await f.text(), file!.columns.length); bench.applyRecipe(r.mapping, r.params, r.unconfirmed); });
      }} />
    </>
  );
}

export function TopBar({ onTheory, ...rest }: { bench: Workbench; view: ViewId; batch: BatchRow[]; onError: (m: string | null) => void; onTheory: () => void }) {
  return (
    <header>
      <h1>PlasmaScope</h1>
      <Records bench={rest.bench} />
      <button type="button" className="control" onClick={onTheory}>Theory</button>
      <a className="control" href="./docs/" target="_blank" rel="noreferrer">Guide</a>
      <span className="spacer" />
      <Export {...rest} />
    </header>
  );
}
