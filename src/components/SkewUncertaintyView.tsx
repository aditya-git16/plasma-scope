import { useMemo } from 'react';
import type { Frame, PlotSpec } from '../export/svg';
import { COLORS } from './format';
import { lissajousSpec } from './LissajousView';
import type { Workbench } from './useWorkbench';
import { WaveChart, type Panel } from './WaveChart';
import { XYChart } from './XYChart';

const POWER: Panel[] = [{ id: 'p', title: 'Instantaneous power at this skew', yLabel: 'P\\;(\\mathrm{W})', unit: 'W', scale: 1, traces: [{ id: 'p', label: '$P(t)$', color: COLORS.current }] }];

export function SkewUncertaintyView({ bench }: { bench: Workbench }) {
  const { params, setParams } = bench, r = bench.result!, R = params.skewRange_ns;
  const curve = useMemo((): PlotSpec => ({
    id: 'curve-skew', title: 'Power against skew', xLabel: '$\\Delta t\\;(\\mathrm{ns})$', yLabel: '$P\\;(\\mathrm{W})$', xRange: [-R, R],
    series: [
      { kind: 'line', x: r.curve.skew_ns, y: r.curve.power, color: COLORS.current, width: 1.8, label: '$P(\\Delta t)$' },
      { kind: 'dots', x: [0], y: [r.powerZeroSkew], color: COLORS.reference, radius: 4, label: '$\\Delta t=0$' },
    ],
    vLines: [
      { at: 0, color: COLORS.reference, dash: '4 3' },
      ...r.zeroSkews_ns.map((s) => ({ at: s, color: COLORS.warn, dash: '2 3', label: '$P=0$' })),
    ],
  }), [r, R]);
  const loop = useMemo(() => lissajousSpec(r, false), [r]);
  const clamp = (x: number) => Math.max(-R, Math.min(R, x));
  const handle = (f: Frame) => (
    <circle
      cx={f.px(r.skew_ns)} cy={f.py(r.power)} r="6" className="handle" fill="#fff" stroke={COLORS.fit} strokeWidth="1.6" tabIndex={0} role="slider"
      aria-label="Applied skew" aria-valuemin={-R} aria-valuemax={R} aria-valuenow={r.skew_ns}
      onKeyDown={(e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); setParams({ skew_ns: clamp(params.skew_ns + d) }); } }}
      onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        e.stopPropagation();
        setParams({ skew_ns: +clamp(f.ix(e.clientX - e.currentTarget.ownerSVGElement!.getBoundingClientRect().left)).toFixed(1) });
      }}
    />
  );
  return (
    <div className="skew-view">
      <XYChart spec={curve} snapX overlay={handle} />
      <XYChart spec={loop} />
      <WaveChart bench={bench} panels={POWER} figureId="power-wave" figureTitle="Instantaneous power" />
    </div>
  );
}
