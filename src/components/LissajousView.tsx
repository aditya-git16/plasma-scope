import { useMemo } from 'react';
import type { Result } from '../core/analysis';
import type { EdgeId, EdgeWindows } from '../core/types';
import type { Frame, PlotSeries, PlotSpec } from '../export/svg';
import { COLORS, fmt } from './format';
import type { Workbench } from './useWorkbench';
import { XYChart } from './XYChart';

const NAMES: Record<EdgeId, string> = { offRise: 'Off, V rising', onRise: 'On, V rising', offFall: 'Off, V falling', onFall: 'On, V falling' };
const kv = (x: Float64Array) => x.map((v) => v * 1e-3), nc = (x: Float64Array) => x.map((q) => q * 1e9);
const every = (x: Float64Array, n: number) => x.filter((_, k) => k % n === 0);
const close = (x: Float64Array) => [...x, x[0]];

export function lissajousSpec(r: Result, withFit: boolean): PlotSpec {
  const { mean, cycles } = r.loop, step = Math.max(1, Math.ceil(cycles.length / 40));
  const series: PlotSeries[] = cycles.filter((_, k) => k % step === 0).map((c) => ({
    kind: 'line', x: close(every(kv(c.v), 2)), y: close(every(nc(c.q), 2)), color: COLORS.cycle, opacity: COLORS.cycleOpacity, width: 1,
  }));
  series.push({ kind: 'line', x: close(kv(mean.v)), y: close(nc(mean.q)), color: COLORS.fit, width: 2, label: `Mean of ${cycles.length} cycles` });
  if (withFit && r.fit?.resolved) {
    const c = r.fit.corners;
    series.push({ kind: 'line', x: [...c, c[0]].map((p) => p[0] * 1e-3), y: [...c, c[0]].map((p) => p[1] * 1e9), color: COLORS.reference, width: 1.5, dash: '6 4', label: 'Fitted parallelogram' });
  }
  return { id: withFit ? 'lissajous' : 'lissajous-live', title: 'Charge–voltage loop', xLabel: '$V\\;(\\mathrm{kV})$', yLabel: '$Q\\;(\\mathrm{nC})$', series };
}

export function LissajousView({ bench }: { bench: Workbench }) {
  const { params, setParams, file } = bench, r = bench.result!, fit = r.fit;
  const spec = useMemo(() => lissajousSpec(r, true), [r]);
  if (!fit) return <p className="empty">The charge–voltage loop needs whole cycles. Change the window under Advanced.</p>;

  const windows = Object.fromEntries(fit.edges.map((e) => [e.id, e.window])) as EdgeWindows;
  const change = (id: EdgeId, k: 0 | 1, volts: number) => {
    const w: [number, number] = [...windows[id]];
    w[k] = volts;
    const gap = 0.02 * fit.v0;
    if (w[1] - w[0] < gap) w[k] = k === 0 ? w[1] - gap : w[0] + gap;
    setParams({ edges: { ...windows, [id]: w } });
  };
  const handles = (f: Frame) => fit.edges.map((e) => {
    const at = (v: number) => [f.px(v * 1e-3), f.py((e.intercept + e.slope * v) * 1e9)];
    const [a, b] = e.window.map(at);
    if (![...a, ...b].every(Number.isFinite)) return null;
    return (
      <g key={e.id}>
        <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={COLORS.reference} strokeWidth="4" opacity="0.3" pointerEvents="none" />
        {([a, b] as const).map(([x, y], k) => (
          <circle
            key={k} cx={x} cy={y} r="5" className="handle" fill="#fff" stroke={COLORS.reference} strokeWidth="1.5" tabIndex={0} role="slider"
            aria-label={`${NAMES[e.id]}: window ${k ? 'end' : 'start'}`} aria-valuenow={+(e.window[k] / 1e3).toFixed(3)} aria-valuetext={`${fmt(e.window[k] / 1e3)} kV`}
            onKeyDown={(ev) => {
              const d = { ArrowRight: 1, ArrowLeft: -1 }[ev.key];
              if (d) { ev.preventDefault(); change(e.id, k as 0 | 1, e.window[k] + d * 0.01 * fit.v0); }
            }}
            onPointerDown={(ev) => { ev.stopPropagation(); ev.currentTarget.setPointerCapture(ev.pointerId); }}
            onPointerMove={(ev) => {
              if (!ev.currentTarget.hasPointerCapture(ev.pointerId)) return;
              ev.stopPropagation();
              const box = ev.currentTarget.ownerSVGElement!.getBoundingClientRect();
              change(e.id, k as 0 | 1, f.ix(ev.clientX - box.left) * 1e3);
            }}
          />
        ))}
      </g>
    );
  });
  return <div className="stack"><XYChart spec={spec} overlay={handles} resetKey={`${file?.name}-${params.mode}`} /></div>;
}
