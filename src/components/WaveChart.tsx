import { useEffect, useMemo, useRef, useState } from 'react';
import uPlot from 'uplot';
import type { Pulse } from '../core/microdischarge';
import type { TraceId, WaveView } from '../core/analysis';
import { MARGIN, type PlotSpec } from '../export/svg';
import { ask, latestOnly } from '../workers/client';
import { fmt } from './format';
import { useFigure } from './figures';
import type { Workbench } from './useWorkbench';
import { M, Prose } from './math';
import { useSize } from './XYChart';

export interface Trace { id: TraceId; label: string; color: string; width?: number; dash?: number[] }
export interface Panel {
  id: string;
  title: string;
  /** Axis label in LaTeX. */
  yLabel: string;
  unit: string;
  /** Multiplies SI values into the display unit. */
  scale: number;
  traces: Trace[];
  /** Horizontal reference lines in display units. */
  lines?: { at: number; color: string }[];
  markers?: { pulses: Pulse[]; color: string };
}

export const TIME = '$t\\;(\\mu\\mathrm{s})$';

interface Props { bench: Workbench; panels: Panel[]; figureId: string; figureTitle: string }

// uPlot scales fonts for high-density screens only when the size is a whole number of pixels.
const FONT = "12px 'IBM Plex Sans', sans-serif", HEAD = 26, FOOT = 26;

/** Stacked, synchronised time-domain panels. Samples are reduced to min/max pairs in the worker. */
export function WaveChart({ bench, panels, figureId, figureTitle }: Props) {
  const { range, setRange, span, revision, result } = bench;
  const [box, size] = useSize<HTMLDivElement>();
  const plots = useRef<uPlot[]>([]), hosts = useRef<(HTMLDivElement | null)[]>([]), values = useRef<Record<string, HTMLSpanElement | null>>({});
  const [view, setView] = useState<WaveView | null>(null);
  const live = useRef({ panels, range, span, result, setRange, view });
  live.current = { panels, range, span, result, setRange, view };

  const fetchView = useMemo(() => latestOnly(async (from: number, to: number, buckets: number, ids: TraceId[]) => {
    try { setView(await ask({ type: 'view', from, to, buckets, ids })); } catch { /* the analysis error is already shown */ }
  }), []);
  const ids = [...new Set(panels.flatMap((p) => p.traces.map((t) => t.id)))].join();
  useEffect(() => {
    if (revision && result && size.width) fetchView(range[0], range[1], Math.max(400, Math.round(size.width * 1.2)), ids.split(',') as TraceId[]);
  }, [fetchView, revision, result, range, size.width, ids]);

  const structure = JSON.stringify(panels.map((p) => [p.id, p.traces]));
  const height = Math.max(110, Math.floor((size.height - HEAD * panels.length - FOOT - 20) / panels.length));

  useEffect(() => {
    if (!size.width) return;
    const sync = uPlot.sync('wave');
    const made = live.current.panels.map((panel, index) => {
      const last = index === live.current.panels.length - 1;
      const u = new uPlot({
        width: size.width, height: height + (last ? 20 : 0), legend: { show: false }, padding: [8, 20, 0, 0],
        cursor: { sync: { key: sync.key }, drag: { x: true, y: false, setScale: false }, points: { size: 6 }, y: false },
        scales: {
          x: { time: false, range: () => [live.current.range[0] * 1e6, live.current.range[1] * 1e6] },
          y: { range: (_u, lo, hi) => { const m = hi > lo ? 0.07 * (hi - lo) : Math.abs(hi) * 0.1 || 1; return [lo - m, hi + m]; } },
        },
        axes: [
          // Panels share one time axis, so only the last prints its numbers.
          { font: FONT, stroke: '#37424c', size: last ? 28 : 8, grid: { stroke: '#eff1f3', width: 1 }, ticks: { stroke: '#8794a0', width: 1, size: 4 }, values: (_u, v) => v.map((x) => (last ? String(+x.toFixed(6)).replace('-', '−') : '')) },
          { font: FONT, stroke: '#37424c', size: MARGIN.left, grid: { stroke: '#eff1f3', width: 1 }, ticks: { stroke: '#8794a0', width: 1, size: 4 }, values: (_u, v) => v.map((x) => String(+x.toFixed(6)).replace('-', '−')) },
        ],
        series: [{}, ...panel.traces.map((t): uPlot.Series => ({ stroke: t.color, width: t.width ?? 1.25, dash: t.dash, points: { show: false } }))],
        hooks: {
          drawAxes: [(p) => {
            const { result: r, panels: now } = live.current, g = p.ctx, { left, top, width: w, height: h } = p.bbox;
            g.save();
            g.beginPath(); g.rect(left, top, w, h); g.clip();
            if (r) {
              const X = (s: number) => p.valToPos(s * 1e6, 'x', true);
              g.fillStyle = '#f6f8f9';
              g.fillRect(left, top, Math.max(0, X(r.tStart) - left), h);
              g.fillRect(X(r.tEnd), top, Math.max(0, left + w - X(r.tEnd)), h);
              g.strokeStyle = '#d9dee2'; g.lineWidth = devicePixelRatio;
              g.beginPath();
              for (const b of r.bounds_s) { g.moveTo(X(b), top); g.lineTo(X(b), top + h); }
              g.stroke();
            }
            g.setLineDash([5 * devicePixelRatio, 4 * devicePixelRatio]);
            for (const l of now[index]?.lines ?? []) {
              const y = p.valToPos(l.at, 'y', true);
              g.strokeStyle = l.color; g.beginPath(); g.moveTo(left, y); g.lineTo(left + w, y); g.stroke();
            }
            g.restore();
          }],
          draw: [(p) => {
            const g = p.ctx, { left, top, width: w, height: h } = p.bbox, m = live.current.panels[index]?.markers;
            g.save();
            g.setLineDash([]); // uPlot leaves the dash of the last series set
            const line = Math.max(1, Math.round(devicePixelRatio)), half = (line % 2) / 2; // whole device pixels, so the frame stays sharp
            g.strokeStyle = '#8794a0'; g.lineWidth = line;
            g.strokeRect(left + half, top + half, w, h);
            if (m) {
              g.beginPath(); g.rect(left, top, w, h); g.clip();
              g.fillStyle = m.color;
              const [a, b] = live.current.range, s = 3 * devicePixelRatio;
              for (const q of m.pulses) {
                if (q.t < a || q.t > b) continue;
                const x = p.valToPos(q.t * 1e6, 'x', true), up = q.peak > 0, y = up ? top + 2 * s : top + h - 2 * s, d = up ? s : -s;
                g.beginPath(); g.moveTo(x - s, y - d); g.lineTo(x + s, y - d); g.lineTo(x, y + d); g.fill();
              }
            }
            g.restore();
          }],
          setCursor: [(p) => {
            const k = p.cursor.idx, inside = k !== null && k !== undefined && (p.cursor.left ?? -1) >= 0;
            panel.traces.forEach((t, j) => {
              const el = values.current[`${panel.id}.${t.id}`];
              if (el) el.textContent = inside ? fmt(p.data[j + 1][k] as number) : '';
            });
            const el = values.current.time;
            if (el && index === 0) el.textContent = inside ? `${(p.data[0][k] as number).toFixed(3)} µs` : '';
          }],
          setSelect: [(p) => {
            if (p.select.width > 3) {
              live.current.setRange([p.posToVal(p.select.left, 'x') * 1e-6, p.posToVal(p.select.left + p.select.width, 'x') * 1e-6]);
            }
            p.setSelect({ left: 0, top: 0, width: 0, height: 0 }, false);
          }],
        },
      }, [[], ...panel.traces.map(() => [])] as unknown as uPlot.AlignedData, hosts.current[index]!);

      const clamp = (a: number, b: number): [number, number] => {
        const [s0, s1] = live.current.span, w = Math.min(b - a, s1 - s0);
        const lo = Math.min(Math.max(a, s0), s1 - w);
        return [lo, lo + w];
      };
      u.over.addEventListener('wheel', (e) => {
        e.preventDefault();
        const [a, b] = live.current.range;
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
          const d = (e.deltaX / u.over.clientWidth) * (b - a);
          live.current.setRange(clamp(a + d, b + d));
          return;
        }
        const at = a + (e.offsetX / u.over.clientWidth) * (b - a), k = Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * 0.002)));
        const w = Math.max((b - a) * k, 20e-9);
        live.current.setRange(clamp(at - ((at - a) / (b - a)) * w, at + ((b - at) / (b - a)) * w));
      }, { passive: false });
      u.over.addEventListener('mousedown', (e) => {
        if (!e.shiftKey) return;
        e.stopImmediatePropagation();
        const [a, b] = live.current.range, x0 = e.clientX, w = u.over.clientWidth;
        const move = (m: MouseEvent) => { const d = ((x0 - m.clientX) / w) * (b - a); live.current.setRange(clamp(a + d, b + d)); };
        const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); };
        addEventListener('mousemove', move); addEventListener('mouseup', up);
      }, { capture: true });
      u.over.addEventListener('dblclick', () => live.current.setRange(live.current.span));
      return u;
    });
    plots.current = made;
    return () => { for (const u of made) u.destroy(); plots.current = []; };
  }, [structure, size.width, height]);

  useEffect(() => {
    if (!view) return;
    const t = view.t.map((x) => x * 1e6);
    plots.current.forEach((u, k) => {
      const panel = live.current.panels[k];
      if (!panel || panel.traces.some((q) => !view.traces[q.id])) return;
      u.setData([t, ...panel.traces.map((q) => view.traces[q.id].map((x) => x * panel.scale))] as unknown as uPlot.AlignedData);
    });
  }, [view, structure, size.width, height, panels]);

  useFigure({
    id: figureId, title: figureTitle, width: 900, height: 230 * panels.length,
    specs: () => panels.map((p, k): PlotSpec => {
      const t = view ? Array.from(view.t, (x) => x * 1e6) : [];
      return {
        id: p.id, title: p.title, xLabel: k === panels.length - 1 ? TIME : '', yLabel: `$${p.yLabel}$`, xRange: [range[0] * 1e6, range[1] * 1e6],
        series: p.traces.map((q) => ({ kind: 'line', x: t, y: view?.traces[q.id] ? view.traces[q.id].map((x) => x * p.scale) : [], color: q.color, width: q.width ?? 1.1, dash: q.dash?.join(' '), label: q.label })),
        hLines: p.lines?.map((l) => ({ at: l.at, color: l.color, dash: '5 4' })),
      };
    }),
  });

  return (
    <div className="wave-box" ref={box}>
      {panels.map((p, k) => (
        <div key={p.id} className="wave-panel">
          <div className="wave-head" style={{ height: HEAD, paddingLeft: MARGIN.left }}>
            <span><Prose>{p.title}</Prose></span>
            {p.traces.map((t) => (
              <span key={t.id} className="trace-key">
                {p.traces.length > 1 && <><i style={{ borderTopColor: t.color, borderTopStyle: t.dash ? 'dashed' : 'solid' }} /><span><Prose>{t.label}</Prose></span></>}
                <span className="value" data-unit={p.unit} ref={(el) => { values.current[`${p.id}.${t.id}`] = el; }} />
              </span>
            ))}
            {k === 0 && <span className="cursor-time"><M>t</M><span className="value" ref={(el) => { values.current.time = el; }} /></span>}
          </div>
          <div className="wave-plot">
            <span className="ylabel" style={{ top: height / 2 }}><M>{p.yLabel}</M></span>
            <div ref={(el) => { hosts.current[k] = el; }} />
          </div>
        </div>
      ))}
      <div className="wave-foot" style={{ height: FOOT, paddingLeft: MARGIN.left }}><Prose>{TIME}</Prose></div>
    </div>
  );
}
