import { useMemo } from 'react';
import type { PlotSpec } from '../export/svg';
import { COLORS } from './format';
import type { Workbench } from './useWorkbench';
import { WaveChart, type Panel } from './WaveChart';
import { XYChart } from './XYChart';

export function WaveformView({ bench, harmonics }: { bench: Workbench; harmonics: boolean }) {
  const r = bench.result!;
  const panels = useMemo((): Panel[] => [
    { id: 'v', title: 'Applied voltage', yLabel: 'V\\;(\\mathrm{kV})', unit: 'kV', scale: 1e-3, traces: [{ id: 'v', label: '$V(t)$', color: COLORS.voltage, width: 1.5 }] },
    { id: 'i', title: r.mode === 'qv' ? 'Current, from $dQ/dt$' : 'Current', yLabel: 'I\\;(\\mathrm{mA})', unit: 'mA', scale: 1e3, traces: [{ id: 'i', label: '$I(t)$', color: COLORS.current }] },
    { id: 'p', title: 'Instantaneous power $P(t)=V(t)\\,I(t)$, average dashed', yLabel: 'P\\;(\\mathrm{W})', unit: 'W', scale: 1, traces: [{ id: 'p', label: '$P(t)$', color: COLORS.current }], lines: [{ at: r.power, color: COLORS.fit }] },
  ], [r.mode, r.power]);
  const spectrum = useMemo((): PlotSpec => {
    const { order, v, i } = r.spectrum, floor = 1e-3;
    return {
      id: 'spectrum', title: 'Harmonics relative to the fundamental', xLabel: 'Harmonic order $h$', yLabel: 'Amplitude (%)', yLog: true, yRange: [0.1, 200], xRange: [0, order.length + 1],
      series: [
        { kind: 'bars', x: order.map((h) => h - 0.17), y: v.map((x) => 100 * Math.max(floor, x / v[0])), width: 0.34, color: COLORS.voltage, label: '$V$' },
        { kind: 'bars', x: order.map((h) => h + 0.17), y: i.map((x) => 100 * Math.max(floor, x / i[0])), width: 0.34, color: COLORS.current, label: '$I$' },
      ],
    };
  }, [r.spectrum]);
  return (
    <div className="stack">
      <WaveChart bench={bench} panels={panels} figureId="waves" figureTitle="Waveforms" />
      {harmonics && <div className="lower"><XYChart spec={spectrum} snapX /></div>}
    </div>
  );
}
