import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { frame, MARGIN, renderSvg, type Frame, type PlotSpec } from '../export/svg';
import { fmt } from './format';
import { useFigure } from './figures';
import { Prose } from './math';

interface Props {
  spec: PlotSpec;
  /** Extra interactive SVG, drawn in plot pixels. */
  overlay?: (f: Frame) => ReactNode;
  /** Keep the current zoom when data change; reset when this key changes. */
  resetKey?: string;
  className?: string;
  /** Snap the readout to the nearest x, for single-valued curves. */
  snapX?: boolean;
}

export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null), [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current!;
    const o = new ResizeObserver(() => setSize({ width: Math.floor(el.clientWidth), height: Math.floor(el.clientHeight) }));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, size] as const;
}

/** X-Y chart with wheel zoom, drag pan, double-click reset and a nearest-point readout. */
export function XYChart({ spec, overlay, resetKey, className, snapX }: Props) {
  const [ref, { width, height }] = useSize<HTMLDivElement>();
  const [zoom, setZoom] = useState<{ x: [number, number]; y: [number, number] } | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number; px: number; py: number; name?: string } | null>(null);
  const layer = useRef<SVGSVGElement>(null), drag = useRef<{ x: number; y: number; f: Frame } | null>(null);
  useEffect(() => setZoom(null), [resetKey]);

  const shown = useMemo(() => (zoom ? { ...spec, xRange: zoom.x, yRange: zoom.y } : spec), [spec, zoom]);
  const svg = useMemo(() => (width > 40 && height > 40 ? renderSvg([shown], width, height, false) : ''), [shown, width, height]);
  const f = useMemo(() => frame(shown, width, height), [shown, width, height]);
  const live = useRef(f);
  live.current = f;
  useFigure({ id: spec.id, title: spec.title, specs: () => [shown], width: Math.max(320, width), height: Math.max(240, height) });

  useEffect(() => {
    const el = layer.current!;
    const wheel = (e: WheelEvent) => {
      const g = live.current, r = el.getBoundingClientRect(), p = e.clientX - r.left, q = e.clientY - r.top;
      if (p < g.left || p > g.left + g.width || q < g.top || q > g.top + g.height) return;
      e.preventDefault();
      const k = Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * 0.002)));
      setZoom({
        x: [g.ix(p + (g.left - p) * k), g.ix(p + (g.left + g.width - p) * k)],
        y: [g.iy(q + (g.top + g.height - q) * k), g.iy(q + (g.top - q) * k)],
      });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  const move = (e: PointerEvent) => {
    const r = layer.current!.getBoundingClientRect(), p = e.clientX - r.left, q = e.clientY - r.top;
    if (drag.current) {
      const g = drag.current.f, dx = p - drag.current.x, dy = q - drag.current.y;
      setZoom({ x: [g.ix(g.left - dx), g.ix(g.left + g.width - dx)], y: [g.iy(g.top + g.height - dy), g.iy(g.top - dy)] });
      return;
    }
    if (p < f.left || p > f.left + f.width || q < f.top || q > f.top + f.height) { setHover(null); return; }
    let best = 20, hit: typeof hover = null;
    for (const s of spec.series) {
      if (!s.label || s.kind === 'errorbars') continue;
      for (let k = 0; k < s.x.length; k++) {
        const a = f.px(s.x[k]), b = f.py(s.y[k]);
        const d = s.kind === 'bars' || snapX ? Math.abs(a - p) : Math.hypot(a - p, b - q);
        if (d < best) { best = d; hit = { x: s.x[k], y: s.y[k], px: a, py: b, name: s.label }; }
      }
    }
    setHover(hit ?? { x: f.ix(p), y: f.iy(q), px: p, py: q });
  };

  return (
    <div className={`chart ${className ?? ''}`} ref={ref}>
      <div dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="chart-head" style={{ left: MARGIN.left, right: MARGIN.right }}>
        <span className="chart-title"><Prose>{spec.title}</Prose></span>
        {spec.series.filter((s) => s.label).map((s) => (
          <span key={s.label} className="key">
            <svg width={s.kind === 'line' ? 22 : 8} height="8" aria-hidden="true">
              {s.kind === 'line' ? <path d="M0 4h22" stroke={s.color} strokeWidth={Math.max(1.5, s.width ?? 1.5)} strokeDasharray={s.dash} /> : <circle cx="4" cy="4" r="3.5" fill={s.color} />}
            </svg>
            <span><Prose>{s.label!}</Prose></span>
          </span>
        ))}
      </div>
      <span className="xlabel" style={{ left: f.left + f.width / 2 }}><Prose>{spec.xLabel}</Prose></span>
      <span className="ylabel" style={{ top: f.top + f.height / 2 }}><Prose>{spec.yLabel}</Prose></span>
      <svg
        ref={layer} className="layer" width={width} height={height} role="img" aria-label={spec.title.replace(/[$\\]/g, '')}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const r = layer.current!.getBoundingClientRect();
          drag.current = { x: e.clientX - r.left, y: e.clientY - r.top, f };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={move}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
        onPointerLeave={() => setHover(null)}
        onDoubleClick={() => setZoom(null)}
      >
        {hover && !drag.current && (
          <g pointerEvents="none">
            <path d={`M${hover.px} ${f.top}V${f.top + f.height}M${f.left} ${hover.py}H${f.left + f.width}`} stroke="#5c6873" strokeWidth="0.8" strokeDasharray="2 2" />
            {hover.name && <circle cx={hover.px} cy={hover.py} r="4" fill="white" stroke="#1d242b" strokeWidth="1.4" />}
          </g>
        )}
        {overlay && width > 40 && overlay(f)}
      </svg>
      {hover && (
        <div className="readout">{fmt(hover.x)}, {fmt(hover.y)}</div>
      )}
      {zoom && <button type="button" className="reset" onClick={() => setZoom(null)}>Reset zoom</button>}
    </div>
  );
}
