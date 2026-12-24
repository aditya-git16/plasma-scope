/** Uniformly sampled record in SI units. Index n is at time t0 + n*dt. */
export interface Signals {
  t0: number;
  dt: number;
  n: number;
  v: Float64Array;
  i: Float64Array | null;
  /** Charge from the monitor capacitor, Q = Cm * Vm. */
  q: Float64Array | null;
}

export type Mode = 'vi' | 'qv';
export type EdgeId = 'offRise' | 'onRise' | 'offFall' | 'onFall';
/** Fit windows as [low, high] applied voltage in volts. */
export type EdgeWindows = Record<EdgeId, [number, number]>;

export interface AnalysisParams {
  mode: Mode;
  /** 'cycles': integer periods. 'record': whole record as one event (single pulses). */
  window: 'cycles' | 'record';
  /** One-based inclusive cycle range. Null means first / last available. */
  firstCycle: number | null;
  lastCycle: number | null;
  /** Search hint for the fundamental, or repetition rate in 'record' mode. */
  freqOverride_kHz: number | null;
  subtractMean: boolean;
  /** Delay of channel 2 to remove: x_corrected(t) = x_measured(t + skew). */
  skew_ns: number;
  skewRange_ns: number;
  /** Smoothing windows for dV/dt and dQ/dt. Null selects T/100 and T/400. */
  dvSmooth_ns: number | null;
  dqSmooth_ns: number | null;
  sigmaSkew_ns: number;
  tolV_pct: number;
  tolI_pct: number;
  cCell_pF: number | null;
  /** Independently known dielectric capacitance, for the partial-discharging correction. */
  cDielTrue_pF: number | null;
  spikeK: number;
  spikeSep_ns: number;
  edges: EdgeWindows | null;
}

export const defaultParams: AnalysisParams = {
  mode: 'vi',
  window: 'cycles',
  firstCycle: null,
  lastCycle: null,
  freqOverride_kHz: null,
  subtractMean: false,
  skew_ns: 0,
  skewRange_ns: 250,
  dvSmooth_ns: null,
  dqSmooth_ns: null,
  sigmaSkew_ns: 10,
  tolV_pct: 3,
  tolI_pct: 1,
  cCell_pF: null,
  cDielTrue_pF: null,
  spikeK: 8,
  spikeSep_ns: 40,
  edges: null,
};
