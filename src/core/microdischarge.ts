export interface Pulse {
  /** Peak time (s, record time base). */
  t: number;
  /** AC phase in degrees; 0 is the upward zero crossing of V. */
  phase: number;
  cycle: number;
  /** Signed peak conduction current relative to its median (A). */
  peak: number;
  /** Signed charge (C). */
  charge: number;
}

export interface PulseResult {
  pulses: Pulse[];
  median: number;
  mad: number;
  threshold: number;
  positivePerCycle: number;
  negativePerCycle: number;
  meanCharge: number;
  /** Capacitance used for the displacement current, and where it came from. */
  cDisp: number;
  cSource: 'fit' | 'user' | 'regression';
}

/** Every k-th sample, at most about 10,000: enough for robust statistics, quick enough for live use. */
export function thin(x: Float64Array): Float64Array {
  const step = Math.max(1, Math.floor(x.length / 10000));
  const y = new Float64Array(Math.floor((x.length - 1) / step) + 1);
  for (let k = 0; k < y.length; k++) y[k] = x[k * step];
  return y;
}

/** Median of the thinned signal. */
export function median(x: Float64Array): number {
  const y = thin(x).sort(), m = y.length >> 1;
  return y.length % 2 ? y[m] : 0.5 * (y[m - 1] + y[m]);
}

/**
 * Detect current pulses in the conduction current over the analysed cycles.
 * A pulse is a run above k*MAD; runs of equal sign closer than the minimum
 * separation are merged. Charge is integrated outward from the peak until the
 * current falls below 5 % of it or 2 MAD, whichever is larger.
 */
export function detectPulses(
  iCond: Float64Array, t0: number, dt: number, bounds: number[], phase0: number, k: number, separation_s: number,
): Omit<PulseResult, 'cDisp' | 'cSource'> {
  const first = Math.ceil(bounds[0]), last = Math.floor(bounds[bounds.length - 1]);
  const win = iCond.subarray(first, last + 1);
  const med = median(win), mad = median(thin(win).map((x) => Math.abs(x - med)));
  const threshold = k * mad, gap = separation_s / dt - 1e-6; // so an exact tie does not depend on rounding
  const pulses: Pulse[] = [];
  let cycle = 0, n = first, prevEnd = -Infinity, prevSign = 0;
  while (n <= last) {
    const y = iCond[n] - med;
    if (Math.abs(y) <= threshold) { n++; continue; }
    const sign = Math.sign(y);
    let peak = n;
    while (n <= last && sign * (iCond[n] - med) > threshold) {
      if (sign * iCond[n] > sign * iCond[peak]) peak = n;
      n++;
    }
    // A pulse that peaks outside the window belongs to the neighbouring cycle.
    if ((peak === first && first > 0 && sign * iCond[first - 1] > sign * iCond[first])
      || (peak === last && last < iCond.length - 1 && sign * iCond[last + 1] > sign * iCond[last])) continue;
    const height = iCond[peak] - med, floor = Math.max(0.05 * Math.abs(height), 2 * mad);
    const merge = sign === prevSign && peak - prevEnd < gap && pulses.length > 0;
    let lo = peak, hi = peak;
    while (lo > first && lo > prevEnd + 1 && sign * (iCond[lo - 1] - med) > floor) lo--;
    while (hi < last && sign * (iCond[hi + 1] - med) > floor && !(hi + 1 >= n && sign * (iCond[hi + 1] - med) > threshold)) hi++;
    let charge = 0;
    for (let j = lo; j <= hi; j++) charge += (iCond[j] - med) * dt;
    n = Math.max(n, hi + 1);
    while (cycle < bounds.length - 2 && peak >= bounds[cycle + 1]) cycle++;
    const T = bounds[cycle + 1] - bounds[cycle];
    const phase = (phase0 + (360 * (peak - bounds[cycle])) / T) % 360;
    if (merge) {
      const p = pulses[pulses.length - 1];
      p.charge += charge;
      if (Math.abs(height) > Math.abs(p.peak)) { p.peak = height; p.t = t0 + peak * dt; p.phase = phase; p.cycle = cycle; }
    } else pulses.push({ t: t0 + peak * dt, phase, cycle, peak: height, charge });
    prevEnd = hi;
    prevSign = sign;
  }
  const cycles = bounds.length - 1, pos = pulses.filter((p) => p.peak > 0).length;
  return {
    pulses, median: med, mad, threshold,
    positivePerCycle: pos / cycles,
    negativePerCycle: (pulses.length - pos) / cycles,
    meanCharge: pulses.length ? pulses.reduce((s, p) => s + Math.abs(p.charge), 0) / pulses.length : NaN,
  };
}
