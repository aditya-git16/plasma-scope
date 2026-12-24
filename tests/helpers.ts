import { evaluate, prepare } from '../src/core/analysis';
import { defaultParams, type AnalysisParams, type Signals } from '../src/core/types';

export const deg = Math.PI / 180;
export const relErr = (a: number, b: number) => Math.abs(a / b - 1);

export function sinePair(o: { f?: number; dt?: number; cycles?: number; phi?: number; start?: number; vrms?: number; irms?: number; dcV?: number; dcI?: number }): Signals {
  const { f = 20e3, dt = 1e-8, cycles = 10.3, phi = 89, start = -0.8, vrms = 5000, irms = 0.02, dcV = 0, dcI = 0 } = o;
  const n = Math.round(cycles / f / dt) + 1, w = 2 * Math.PI * f;
  const v = new Float64Array(n), i = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    v[k] = vrms * Math.SQRT2 * Math.sin(w * k * dt + start) + dcV;
    i[k] = irms * Math.SQRT2 * Math.sin(w * k * dt + start + phi * deg) + dcI;
  }
  return { t0: 0, dt, n, v, i, q: null };
}

/** Ideal DBD under a triangular drive: Q(V) is an exact parallelogram. */
export function parallelogram(o: { cc: number; cd: number; ub: number; v0: number; f: number; dt?: number; cycles?: number }): Signals {
  const { cc, cd, ub, v0, f, dt = 1e-8, cycles = 5.3 } = o;
  const uMin = ub / (1 - cc / cd), n = Math.round(cycles / f / dt) + 1;
  const v = new Float64Array(n), q = new Float64Array(n), top = cd * (v0 - ub);
  for (let k = 0; k < n; k++) {
    const p = (k * dt * f + 0.6) % 1; // 0..0.5 rising, 0.5..1 falling
    const s = p < 0.5 ? 1 : -1, u = -v0 + 4 * v0 * (p < 0.5 ? p : p - 0.5); // travel along the branch
    v[k] = s * u;
    q[k] = s * (u < -v0 + 2 * uMin ? -top + cc * (u + v0) : cd * (u - ub));
  }
  return { t0: 0, dt, n, v, i: null, q };
}

export function run(signals: Signals, params: Partial<AnalysisParams> = {}, overrange = 0) {
  const p = { ...defaultParams, ...params };
  return evaluate(prepare(signals, p, overrange), p.skew_ns);
}
