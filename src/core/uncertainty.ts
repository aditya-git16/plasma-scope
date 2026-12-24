import { powerAt, type SkewCurve } from './skew';

export interface BudgetRow {
  id: 'repeat' | 'skew' | 'voltage' | 'channel2' | 'baseline';
  label: string;
  kind: 'statistical' | 'systematic';
  /** The input quantity, as text. */
  input: string;
  /** Standard uncertainty contributed to P (W). NaN if undefined. */
  sigma: number;
  /** Share of the combined variance, 0..1. */
  share: number;
}

export interface Budget {
  rows: BudgetRow[];
  /** Combined standard uncertainty of P (W). */
  sigma: number;
  relative: number;
}

/**
 * Quadrature budget for the mean power. Tolerances are taken as one standard
 * uncertainty. The skew term uses the exact curve, half the power change over
 * +-sigma, so it stays correct where P(skew) is not linear.
 */
export function buildBudget(input: {
  power: number; cycleStd: number; cycles: number; curve: SkewCurve; skew_s: number; sigmaSkew_s: number;
  tolV: number; tolX: number; baselineDelta: number; channel2: string;
}): Budget {
  const { power, curve, skew_s, sigmaSkew_s: ds, cycles } = input;
  const P = Math.abs(power);
  const rows: BudgetRow[] = [
    {
      id: 'repeat', label: 'Cycle-to-cycle repeatability', kind: 'statistical',
      input: cycles > 1 ? `s = ${input.cycleStd < 1e-6 * P ? '0' : input.cycleStd.toPrecision(3)} W, N = ${cycles}` : 'needs N > 1 cycles',
      sigma: input.cycleStd / Math.sqrt(cycles), share: 0,
    },
    {
      id: 'skew', label: 'Channel timing skew', kind: 'systematic', input: `±${+(ds * 1e9).toPrecision(4)} ns`,
      sigma: 0.5 * Math.abs(powerAt(curve, skew_s + ds) - powerAt(curve, skew_s - ds)), share: 0,
    },
    { id: 'voltage', label: 'Voltage probe attenuation', kind: 'systematic', input: `±${+(input.tolV * 100).toPrecision(4)} %`, sigma: P * input.tolV, share: 0 },
    { id: 'channel2', label: input.channel2, kind: 'systematic', input: `±${+(input.tolX * 100).toPrecision(4)} %`, sigma: P * input.tolX, share: 0 },
    { id: 'baseline', label: 'Baseline (DC subtraction on or off)', kind: 'systematic', input: 'measured', sigma: Math.abs(input.baselineDelta), share: 0 },
  ];
  const variance = rows.reduce((s, r) => s + (Number.isFinite(r.sigma) ? r.sigma ** 2 : 0), 0);
  for (const r of rows) r.share = variance > 0 && Number.isFinite(r.sigma) ? r.sigma ** 2 / variance : 0;
  return { rows, sigma: Math.sqrt(variance), relative: Math.sqrt(variance) / P };
}
