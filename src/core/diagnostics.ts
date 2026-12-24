import type { LissajousFit } from './lissajous';
import { median } from './microdischarge';

export type Status = 'pass' | 'warn' | 'fail' | 'na';

export interface Check {
  id: 'clipping' | 'phase' | 'polarity' | 'cycles' | 'offset' | 'capacitance';
  title: string;
  status: Status;
  value: string;
  /** May hold LaTeX between dollar signs. */
  message: string;
}

export interface ClipInfo {
  clipped: boolean;
  longestRun: number;
  /** Longest flat top a sine of this amplitude and resolution would show unclipped. */
  expectedRun: number;
  runs: number;
  rail: number;
}

/**
 * Look for flat-topped runs at the extreme code. A clean sine on a coarse ADC
 * also has a flat top, so the run is compared with the dwell time of an
 * unclipped sine at the measured amplitude and resolution.
 */
export function detectClipping(x: Float64Array, samplesPerCycle: number): ClipInfo {
  const n = x.length;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { if (x[i] < lo) lo = x[i]; if (x[i] > hi) hi = x[i]; }
  // Resolution: smallest non-zero step seen between neighbouring samples.
  let lsb = Infinity;
  const tiny = (hi - lo) * 1e-6;
  for (let i = 1; i < n; i++) {
    const d = Math.abs(x[i] - x[i - 1]);
    if (d > tiny && d < lsb) lsb = d;
  }
  const amp = 0.5 * (hi - lo);
  if (!(amp > 0)) return { clipped: false, longestRun: 0, expectedRun: 0, runs: 0, rail: hi };
  const q = Number.isFinite(lsb) ? lsb : tiny;
  const expected = (samplesPerCycle / Math.PI) * Math.acos(Math.max(-1, 1 - q / amp));
  const limit = Math.max(4, 1.5 * expected + 3);
  let worst: ClipInfo = { clipped: false, longestRun: 0, expectedRun: expected, runs: 0, rail: hi };
  const rest = median(x);
  for (const rail of [hi, lo]) {
    // A pulsed signal idling at its minimum is at rest, not clipped.
    if (Math.abs(rail - rest) < 0.2 * amp) continue;
    let run = 0, longest = 0, runs = 0;
    for (let i = 0; i <= n; i++) {
      if (i < n && Math.abs(x[i] - rail) <= tiny) run++;
      else {
        if (run >= limit) runs++;
        if (run > longest) longest = run;
        run = 0;
      }
    }
    if (longest > worst.longestRun) worst = { clipped: longest >= limit, longestRun: longest, expectedRun: expected, runs, rail };
  }
  return worst;
}

export interface CheckInput {
  mode: 'vi' | 'qv';
  windowed: boolean;
  clipV: ClipInfo;
  clipX: ClipInfo;
  overrange: number;
  phase: number;
  power: number;
  apparent: number;
  /** dP/d(skew) at the applied skew, W per 10 ns. */
  slopePer10ns: number;
  area: number;
  /** Mean power over the untrimmed record (W). */
  rawPower: number;
  recordCycles: number;
  dcV: number; rmsV: number;
  /** Channel 2 as recorded: current (A) or monitor charge (C). */
  dcX: number; rmsX: number;
  subtracted: boolean;
  fit: LissajousFit | null;
}

const pct = (x: number) => `${(100 * x).toFixed(Math.abs(x) < 0.1 ? 2 : 1)} %`;
const sig = (x: number, n = 3) => (Number.isFinite(x) ? String(+x.toPrecision(n)) : 'n/a');

/** Check message without LaTeX, for tooltips. */
export const plainMessage = (s: string) => s.replace(/\\(mathrm|varphi|Delta)/g, (_, w) => ({ mathrm: '', varphi: 'φ', Delta: 'Δ' })[w as string]!).replace(/[${}_]/g, '').replace(/\^2/g, '²');

export function runChecks(c: CheckInput): Check[] {
  const out: Check[] = [];
  const x = c.mode === 'vi' ? 'I' : 'Vm', tx = c.mode === 'vi' ? '$I$' : '$V_m$';

  const bad = [c.clipV.clipped && ['V', c.clipV], c.clipX.clipped && [x, c.clipX]].filter(Boolean) as [string, ClipInfo][];
  out.push(bad.length || c.overrange
    ? {
        id: 'clipping', title: 'ADC clipping', status: 'fail',
        value: bad.map(([ch, k]) => `${ch}: ${k.longestRun} flat samples`).join(', ') || `${c.overrange} over-range`,
        message: bad.map(([ch, k]) => `$${ch === 'Vm' ? 'V_m' : ch}$ holds its extreme value for ${k.longestRun} consecutive samples in ${k.runs} place(s); an unclipped sine would dwell for about ${Math.round(k.expectedRun)}.`).join(' ')
          + (c.overrange ? ` The file marks ${c.overrange} samples as over-range.` : '')
          + ' Peaks, power and capacitances are not trustworthy. Increase the vertical range and record again.',
      }
    : { id: 'clipping', title: 'ADC clipping', status: 'pass', value: 'none', message: `No flat-topped runs in $V$ or ${tx}.` });

  const relSlope = Math.abs(c.slopePer10ns / c.power);
  const risky = Math.abs(c.phase) > 85;
  out.push(!c.windowed
    ? { id: 'phase', title: 'Capacitive phase', status: 'na', value: 'n/a', message: 'Phase is undefined for a single-event window.' }
    : {
        id: 'phase', title: 'Capacitive phase', status: risky ? 'warn' : 'pass', value: `${c.phase.toFixed(2)}°`,
        message: risky
          ? `$|\\varphi|$ exceeds 85°. Each 10 ns of channel skew changes the power by ${sig(Math.abs(c.slopePer10ns))} W (${pct(relSlope)}). Deskew the probes before quoting this power.`
          : `10 ns of channel skew changes the power by ${sig(Math.abs(c.slopePer10ns))} W (${pct(relSlope)}).`,
      });

  const turn = c.area > 0 ? 'counter-clockwise' : 'clockwise';
  let polarity = `Energy per cycle is positive and the Q–V loop runs ${turn}.`;
  if (c.power < 0) {
    polarity = c.windowed && c.phase > 90 && c.phase < 100
      ? `Energy per cycle is negative (loop ${turn}) with $\\varphi$ just above 90°. Timing skew can cause this without a wiring error: check $\\Delta t$ first, then polarity.`
      : `Energy per cycle is negative and the Q–V loop runs ${turn}. Channel 2 or the voltage probe is probably inverted. Use the invert switch in the channel mapping.`;
  }
  out.push({ id: 'polarity', title: 'Polarity', status: c.power < 0 ? 'fail' : 'pass', value: turn, message: polarity });

  const diff = Math.abs((c.rawPower - c.power) / c.power);
  out.push(!c.windowed
    ? { id: 'cycles', title: 'Integer cycles', status: 'na', value: 'full record', message: 'The whole record is integrated as one event.' }
    : {
        id: 'cycles', title: 'Integer cycles', status: diff > 0.02 ? 'warn' : 'pass', // never a failure: the reported power is already trimmed
        value: diff > 10 ? 'over 1000 % bias' : `${pct(diff)} bias`,
        message: `The raw record spans ${c.recordCycles.toFixed(2)} cycles. Integrating all of it gives ${sig(c.rawPower, 4)} W, against ${sig(c.power, 4)} W over whole cycles. `
          + (diff > 0.02 ? 'The reported values use whole cycles only.' : 'Truncation has little effect here.'),
      });

  const rv = Math.abs(c.dcV) / c.rmsV, rx = Math.abs(c.dcX) / c.rmsX;
  // A constant monitor-capacitor offset cannot change a closed loop area, so only V counts in Q-V mode.
  const big = rv > 0.02 || (c.mode === 'vi' && rx > 0.02);
  out.push({
    id: 'offset', title: 'DC offset', status: big ? 'warn' : 'pass',
    value: `V ${pct(rv)}, ${x} ${pct(rx)}`,
    message: `The mean of $V$ is ${pct(rv)} of its rms value and the mean of ${tx} is ${pct(rx)} of its rms value, as measured. `
      + (c.mode === 'qv' ? 'An offset on $V_m$ does not change the loop area. ' : '')
      + (big ? (c.subtracted ? 'Mean subtraction is on.' : 'Mean subtraction is off: compare both settings.') : 'Within the 2 % limit.'),
  });

  const f = c.fit;
  if (!f) {
    out.push({ id: 'capacitance', title: 'Lissajous capacitances', status: 'na', value: 'n/a', message: 'No closed Q–V loop is available for a single event.' });
  } else if (!(f.cDiel > f.cCell) || !(f.cCell > 0)) {
    out.push({ id: 'capacitance', title: 'Lissajous capacitances', status: 'fail', value: 'unphysical', message: `Plasma-on slope ${sig(f.cDiel * 1e12)} pF does not exceed plasma-off slope ${sig(f.cCell * 1e12)} pF, which is unphysical for a series gap and barrier. Adjust the edge windows or check that the discharge ignites.` });
  } else if (!f.resolved) {
    out.push({ id: 'capacitance', title: 'Lissajous capacitances', status: 'warn', value: 'no parallelogram', message: `The loop is ${f.cDiel / f.cCell > 1.2 ? 'described better by an ellipse (a linear lossy load) than by a parallelogram' : 'without two distinct slopes'}, so no discharge phase is resolved. Capacitances and burning voltage are not meaningful.` });
  } else if (!(f.minR2 >= 0.98)) {
    out.push({ id: 'capacitance', title: 'Lissajous capacitances', status: 'warn', value: `R² ${(Math.floor(f.minR2 * 1e4) / 1e4).toFixed(4)}`, message: `The poorest edge fit has $R^2$ = ${sig(f.minR2, 4)} (limit 0.98). Move the edge windows onto straight sections.` });
  } else {
    out.push({ id: 'capacitance', title: 'Lissajous capacitances', status: 'pass', value: `R² ${(Math.floor(f.minR2 * 1e4) / 1e4).toFixed(4)}`, message: `$C_\\mathrm{diel}$ (${sig(f.cDiel * 1e12)} pF) exceeds $C_\\mathrm{cell}$ (${sig(f.cCell * 1e12)} pF) and all edges are linear.` });
  }
  return out;
}
