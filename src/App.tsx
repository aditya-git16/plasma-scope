import { useCallback, useEffect, useState } from 'react';
import { BatchCompareView } from './components/BatchCompareView';
import { LissajousView } from './components/LissajousView';
import { Chevron, Prose } from './components/math';
import { MicrodischargeView } from './components/MicrodischargeView';
import { ParametersPanel } from './components/ParametersPanel';
import { ResultsPanel } from './components/ResultsPanel';
import { SkewUncertaintyView } from './components/SkewUncertaintyView';
import { Theory } from './components/Theory';
import { TopBar } from './components/TopBar';
import { requested, useWorkbench, type ViewId } from './components/useWorkbench';
import { WaveformView } from './components/WaveformView';
import type { BatchRow } from './workers/protocol';

const VIEWS: [ViewId, string][] = [['overview', 'Waveforms'], ['lissajous', 'Lissajous'], ['skew', 'Skew and uncertainty'], ['pulses', 'Microdischarges'], ['batch', 'Compare runs']];

export function App() {
  const bench = useWorkbench(), { file, mapping, params, setParams, result, error, loading, openFiles, unconfirmed, confirm, setRange, span } = bench;
  const [view, setView] = useState<ViewId>(() => VIEWS.find(([id]) => id === requested.get('view'))?.[0] ?? 'overview'), [theory, setTheory] = useState(false), [harmonics, setHarmonics] = useState(false);
  const [folded, setFolded] = useState(false), [dragging, setDragging] = useState(false), [batch, setBatch] = useState<BatchRow[]>([]), [problem, setProblem] = useState<string | null>(null);
  const closeTheory = useCallback(() => setTheory(false), []);

  // Follow the mapping: a mode without its channel cannot run.
  useEffect(() => {
    if (!mapping) return;
    if (params.mode === 'vi' && !mapping.i && mapping.m) setParams({ mode: 'qv' });
    if (params.mode === 'qv' && !mapping.m && mapping.i) setParams({ mode: 'vi' });
  }, [mapping, params.mode, setParams]);

  useEffect(() => {
    let depth = 0;
    const files = (e: DragEvent) => e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => { if (files(e)) { depth++; setDragging(true); } };
    const leave = () => { if (--depth <= 0) { depth = 0; setDragging(false); } };
    const over = (e: DragEvent) => { if (files(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      e.preventDefault();
      const f = [...(e.dataTransfer?.files ?? [])];
      if (f.length) void openFiles(f);
    };
    // Capture phase, so the overlay clears even when a child handles the drop.
    const clear = () => { depth = 0; setDragging(false); };
    addEventListener('dragenter', enter); addEventListener('dragleave', leave); addEventListener('dragover', over); addEventListener('drop', drop); addEventListener('drop', clear, true);
    return () => { removeEventListener('dragenter', enter); removeEventListener('dragleave', leave); removeEventListener('dragover', over); removeEventListener('drop', drop); removeEventListener('drop', clear, true); };
  }, [openFiles]);

  const timed = view === 'overview' || view === 'skew' || view === 'pulses', runs = view === 'batch';
  const message = problem ?? error;
  return (
    <>
      <div className="app" inert={theory}>
        <TopBar bench={bench} view={view} batch={batch} onError={setProblem} onTheory={() => setTheory(true)} />
        <main className={[runs && 'wide', folded && 'folded'].filter(Boolean).join(' ')} aria-busy={loading}>
          {folded
            ? <aside className="rail" aria-label="Parameters"><button type="button" aria-expanded={false} onClick={() => setFolded(false)}>Parameters</button></aside>
            : <ParametersPanel bench={bench} view={view} onFold={() => setFolded(true)} />}
          <article>
            <nav className="viewbar" aria-label="View">
              {VIEWS.map(([id, name]) => <button key={id} type="button" className={id === view ? 'on' : ''} aria-current={id === view ? 'page' : undefined} onClick={() => setView(id)}>{name}</button>)}
            </nav>
            {message && <p className="notice fail" role="alert">{message}</p>}
            {result && unconfirmed.length > 0 && (
              <div className="notice warn assumed">
                <p>Not stated in the file, so assumed:</p>
                <ul>{unconfirmed.map((a) => <li key={a.id}><Prose>{a.message}</Prose></li>)}</ul>
                <button type="button" onClick={confirm}>These are correct</button>
              </div>
            )}
            {!runs && result?.notes.map((n) => <p key={n} className="notice warn">{n}</p>)}
            <div className="view">
              {runs ? <BatchCompareView bench={bench} rows={batch} setRows={setBatch} />
                : !result ? <p className="empty">{loading ? 'Loading' : error ? '' : 'Drop an oscilloscope CSV to begin.'}</p>
                  : view === 'overview' ? <WaveformView bench={bench} harmonics={harmonics} />
                    : view === 'lissajous' ? <LissajousView bench={bench} />
                      : view === 'skew' ? <SkewUncertaintyView bench={bench} />
                        : <MicrodischargeView bench={bench} />}
            </div>
            {!runs && <div className="statusbar">
              {timed && result && (
                <>
                  <span className="label">Show</span>
                  {result.windowed && [1, 4].filter((n) => n <= result.cycles).map((n) => <button key={n} type="button" onClick={() => setRange([result.bounds_s[0], result.bounds_s[n]])}>{n === 1 ? '1 cycle' : `${n} cycles`}</button>)}
                  <button type="button" title="Drag to zoom, scroll to zoom at the cursor, Shift-drag to pan" onClick={() => setRange(span)}>Full record</button>
                </>
              )}
              {view === 'overview' && <button type="button" className={harmonics ? 'on' : ''} aria-pressed={harmonics} onClick={() => setHarmonics(!harmonics)}>Harmonics<span className={harmonics ? '' : 'up'}><Chevron /></span></button>}
              <span className="spacer" />
              {result && <span className="counts">{result.cycles} {result.cycles === 1 ? 'cycle' : 'cycles'}<i />{result.samples.toLocaleString('en-US')} samples<i />{+(result.sampleRate / 1e6).toPrecision(4)} MS/s</span>}
            </div>}
          </article>
          {!runs && <ResultsPanel result={result} view={view} />}
        </main>
      </div>
      {theory && <Theory onClose={closeTheory} />}
      {dragging && <div className="drop-overlay"><p>{runs ? 'Drop several files on the box to compare them, or one record anywhere to open it' : `Drop to open${file ? ' in place of the current record' : ''}. If each channel is a separate file, drop them together.`}</p></div>}
    </>
  );
}
