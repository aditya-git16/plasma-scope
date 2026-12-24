import { useMemo } from 'react';
import type { PlotSpec } from '../export/svg';
import { COLORS } from './format';
import type { Workbench } from './useWorkbench';
import { WaveChart, type Panel } from './WaveChart';
import { XYChart } from './XYChart';

export function MicrodischargeView({ bench }: { bench: Workbench }) {
  const d = bench.result!.pulses;
  const panels = useMemo((): Panel[] => [
    { id: 'i', title: 'Current', yLabel: 'I\\;(\\mathrm{mA})', unit: 'mA', scale: 1e3, traces: [{ id: 'i', label: '$I$', color: COLORS.current }, { id: 'iDisp', label: '$C_\\mathrm{cell}\\,dV/dt$', color: COLORS.fit, width: 1.5, dash: [6, 4] }] },
    {
      id: 'cond', title: 'Conduction current, pulses marked', yLabel: 'I_\\mathrm{cond}\\;(\\mathrm{mA})', unit: 'mA', scale: 1e3, traces: [{ id: 'iCond', label: '$I_\\mathrm{cond}$', color: COLORS.current }],
      lines: [d.median + d.threshold, d.median - d.threshold].map((x) => ({ at: x * 1e3, color: COLORS.reference })), markers: { pulses: d.pulses, color: COLORS.reference },
    },
  ], [d]);
  const histogram = useMemo((): PlotSpec => {
    const top = Math.max(1e-12, ...d.pulses.map((p) => Math.abs(p.peak))) * 1e3, bins = 30, w = (top * 1.0001) / bins;
    const count = (sign: number) => {
      const h = new Array<number>(bins).fill(0);
      for (const p of d.pulses) if (Math.sign(p.peak) === sign) h[Math.floor((Math.abs(p.peak) * 1e3) / w)]++;
      return h;
    };
    const x = (o: number) => Array.from({ length: bins }, (_, k) => (k + 0.5 + o) * w);
    return {
      id: 'histogram', title: 'Pulse peaks', xLabel: '$|I_p|\\;(\\mathrm{mA})$', yLabel: 'Pulses', xRange: [0, top * 1.02],
      series: [
        { kind: 'bars', x: x(-0.21), y: count(1), width: 0.42 * w, color: COLORS.current, label: '$I_p>0$' },
        { kind: 'bars', x: x(0.21), y: count(-1), width: 0.42 * w, color: COLORS.voltage, label: '$I_p<0$' },
      ],
    };
  }, [d]);
  const map = useMemo((): PlotSpec => {
    const at = (s: number) => d.pulses.filter((p) => Math.sign(p.peak) === s);
    const dots = (s: number, color: string, label: string) => ({ kind: 'dots' as const, x: at(s).map((p) => p.phase), y: at(s).map((p) => p.peak * 1e3), color, radius: 2.5, opacity: 0.55, label });
    const high = Math.max(1e-9, ...d.pulses.map((p) => Math.abs(p.peak) * 1e3)) * 1.08;
    return {
      id: 'phase-map', title: 'Pulse phase', xLabel: 'Phase (°)', yLabel: '$I_p\\;(\\mathrm{mA})$', xRange: [0, 360], yRange: [-high, high], xTicks: [0, 90, 180, 270, 360],
      series: [
        { kind: 'line', x: Array.from({ length: 121 }, (_, k) => 3 * k), y: Array.from({ length: 121 }, (_, k) => 0.9 * high * Math.sin((k * Math.PI) / 60)), color: '#A9B0BC', dash: '3 3', width: 1 },
        dots(1, COLORS.current, '$I_p>0$'), dots(-1, COLORS.voltage, '$I_p<0$'),
      ],
    };
  }, [d]);
  return (
    <div className="stack">
      <WaveChart bench={bench} panels={panels} figureId="pulse-waves" figureTitle="Current and pulses" />
      {d.pulses.length
        ? <div className="lower pair"><XYChart spec={map} /><XYChart spec={histogram} snapX /></div>
        : <div className="lower none"><p>No pulse exceeds the detection threshold.</p></div>}
    </div>
  );
}
