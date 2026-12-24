import type { Result } from '../core/analysis';
import { plainMessage } from '../core/diagnostics';
import type { Assumption, Mapping } from '../core/mapping';
import { defaultParams, type AnalysisParams } from '../core/types';
import type { BatchRow, FileInfo } from '../workers/protocol';

export const RECIPE_VERSION = 1;

/** Headline numbers in SI units, shared by the recipe, the CSV and the Python script. */
export function summary(r: Result): Record<string, number> {
  const f = r.fit, out: Record<string, number> = {
    frequency_Hz: r.frequency, cycles: r.cycles, V_peak_V: r.vPeak, V_pkpk_V: r.vPkPk, V_rms_V: r.vRms, I_peak_A: r.iPeak, I_rms_A: r.iRms,
    S_VA: r.apparent, power_factor: r.powerFactor, E_cycle_J: r.energy, P_avg_W: r.power, P_cycle_std_W: r.perCycle.power.std,
    P_sigma_combined_W: r.budget.sigma, V_mean_V: r.dc.v, P_averaged_loop_W: r.loopPower,
  };
  for (const row of r.budget.rows) out[`P_sigma_${row.id}_W`] = row.sigma;
  if (r.windowed) out.phase_deg = r.phase;
  if (f?.resolved) Object.assign(out, {
    C_cell_F: f.cCell, C_diel_F: f.cDiel, C_gas_F: f.cGas, U_b_V: f.ub, U_min_V: f.uMin, Q_trans_C: f.qTrans, Q_pkpk_C: f.dQ,
  });
  if (f?.resolved && f.partial) Object.assign(out, {
    partial_alpha: f.partial.alpha, partial_U_b_V: f.partial.ub, partial_C_gas_F: f.partial.cGas, partial_Q_trans_C: f.partial.qTrans,
  });
  Object.assign(out, {
    C_displacement_F: r.pulses.cDisp, pulse_threshold_A: r.pulses.threshold, pulses_total: r.pulses.pulses.length,
    pulses_positive_per_cycle: r.pulses.positivePerCycle, pulses_negative_per_cycle: r.pulses.negativePerCycle,
  });
  if (r.pulses.pulses.length) out.pulse_mean_abs_charge_C = r.pulses.meanCharge;
  return Object.fromEntries(Object.entries(out).filter(([, x]) => Number.isFinite(x)));
}

export function makeRecipe(file: FileInfo, mapping: Mapping, params: AnalysisParams, r: Result, unconfirmed: Assumption[] = []) {
  return {
    application: 'PlasmaScope', recipeVersion: RECIPE_VERSION, created: new Date().toISOString(),
    data: { file: file.name, synthetic: file.sample !== null, format: file.format, rows: file.rows, columns: file.columns.map(({ name, unit }) => ({ name, unit })) },
    mapping, parameters: params,
    edgeWindowsUsed_V: r.fit ? Object.fromEntries(r.fit.edges.map((e) => [e.id, e.window])) : null,
    results_SI: summary(r),
    checks: r.checks.map(({ id, status, value }) => ({ id, status, value })),
    notes: r.notes,
    unconfirmedAssumptions: unconfirmed.map(({ id, message }) => ({ id, message: plainMessage(message) })),
  };
}

/** Read a recipe back. Unknown fields are ignored and missing parameters take defaults. */
export function readRecipe(text: string, columns: number): { mapping: Mapping; params: AnalysisParams; unconfirmed: Assumption['id'][] } {
  let o: { unconfirmedAssumptions?: { id: Assumption['id'] }[]; application?: string; recipeVersion?: number; mapping?: Mapping; parameters?: Partial<AnalysisParams> };
  try { o = JSON.parse(text); } catch { throw new Error('The recipe is not valid JSON.'); }
  if (o?.application !== 'PlasmaScope' || !o.mapping?.v || !o.mapping.time || !o.parameters) throw new Error('This JSON file is not a PlasmaScope recipe.');
  if (o.recipeVersion !== RECIPE_VERSION) throw new Error(`Recipe version ${o.recipeVersion} is not supported.`);
  const m = o.mapping, used = [m.v.column, m.i?.column, m.m?.column, m.time.kind === 'column' ? m.time.column : undefined].filter((c) => c !== undefined);
  if (used.some((c) => !Number.isInteger(c) || c < 0 || c >= columns)) throw new Error('The recipe refers to columns that the open file does not have.');
  const params = { ...defaultParams };
  for (const k of Object.keys(params) as (keyof AnalysisParams)[]) if (o.parameters[k] !== undefined) Object.assign(params, { [k]: o.parameters[k] });
  return { mapping: { time: m.time, v: m.v, i: m.i ?? null, m: m.m ?? null }, params, unconfirmed: (o.unconfirmedAssumptions ?? []).map((a) => a.id) };
}

const cell = (x: unknown) => { const s = typeof x === 'number' ? (Number.isFinite(x) ? String(x) : '') : String(x ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = (rows: unknown[][]) => rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';

export function singleCsv(file: FileInfo, r: Result, unconfirmed: Assumption[] = []): string {
  const c = r.perCycle;
  return csv([
    ['file', file.name], ['synthetic', file.sample !== null], ['skew_ns', r.skew_ns], ...unconfirmed.map((a) => ['assumed, not confirmed', plainMessage(a.message)]), [],
    ['quantity', 'value_SI'], ...Object.entries(summary(r)), [],
    ['check', 'status', 'value'], ...r.checks.map((k) => [k.title, k.status, k.value]), [],
    ['cycle', 'P_W', 'E_J', 'V_rms_V', 'I_rms_A', 'V_peak_V', 'I_peak_A', 'phase_deg', 'power_factor'],
    ...c.power.values.map((p, k) => [r.firstCycle + k, p, c.energy.values[k], c.vRms.values[k], c.iRms.values[k], c.vPeak.values[k], c.iPeak.values[k], c.phase.values[k], c.powerFactor.values[k]]),
  ]);
}

export function batchCsv(rows: BatchRow[]): string {
  return csv([
    ['file', 'V_rms_V', 'f_Hz', 'P_avg_W', 'P_sigma_W', 'E_cycle_J', 'C_cell_F', 'C_diel_F', 'U_b_V', 'warnings', 'flags', 'error'],
    ...rows.map((r) => [r.name, r.vRms, r.frequency, r.power, r.sigma, r.energy, ...(r.resolved ? [r.cCell, r.cDiel, r.ub] : ['', '', '']), r.warnings, r.flagged.map((c) => `${c.title}: ${c.status}`).join('; '), r.error ?? '']),
  ]);
}
