import type { Result } from '../core/analysis';
import type { Check } from '../core/diagnostics';
import { stats } from '../core/electrical';
import { Fold, Num, Readings, Section } from './fields';
import { fmt, fmtPm, fmtSpread } from './format';
import { Chevron, M, Prose } from './math';
import type { ViewId } from './useWorkbench';

const mean = (x: number[]) => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : NaN);
/** Rounding noise relative to a natural scale reads as zero. */
const clean = (x: number, scale: number) => (Math.abs(x) < 1e-6 * Math.abs(scale) ? 0 : x);
const minus = (x: string) => x.replace('-', '−');

function Power({ r }: { r: Result }) {
  return (
    <Section title="Discharge power">
      <p className="headline"><M>P</M><span className="power">{fmtPm(r.power, r.budget.sigma)}</span><span className="units">W</span></p>
      <Readings rows={[
        ['Energy per cycle', 'E', fmt(clean(r.energy, r.apparent / r.frequency) * 1e3), 'mJ'],
        ['Apparent power', 'S', fmt(r.apparent), 'VA'],
        r.windowed && ['Phase', '\\varphi', minus(r.phase.toFixed(2)), '°'],
        r.windowed && ['Phase factor', '\\cos\\varphi', fmt(clean(Math.cos((r.phase * Math.PI) / 180), 1))],
        ['Power factor', 'P/S', fmt(clean(r.powerFactor, 1))],
        r.cross && [r.mode === 'vi' ? 'From charge' : 'From current', r.mode === 'vi' ? 'P_Q' : 'P_I', fmt(clean(r.cross.power, r.apparent)), 'W'],
      ]} />
    </Section>
  );
}

function Waveform({ r }: { r: Result }) {
  const vi = r.mode === 'vi';
  return (
    <>
      <Section title="Applied voltage">
        <Readings rows={[
          ['Frequency', 'f', fmt(r.frequency / 1e3, 5), 'kHz'],
          r.windowed && ['Period', 'T', fmt(1e6 / r.frequency, 5), 'µs'],
          ['Peak', 'V_p', fmt(r.vPeak / 1e3), 'kV'],
          ['Peak to peak', 'V_{pp}', fmt(r.vPkPk / 1e3), 'kV'],
          ['Root mean square', 'V_\\mathrm{rms}', fmt(r.vRms / 1e3), 'kV'],
          ['Mean', '\\bar V', fmt(clean(r.dc.v, r.vRms * 10), 3), 'V'],
        ]} />
      </Section>
      <Section title={vi ? 'Current' : 'Current, from the charge'}>
        <Readings rows={[
          ['Peak', 'I_p', fmt(r.iPeak * 1e3), 'mA'],
          ['Root mean square', 'I_\\mathrm{rms}', fmt(r.iRms * 1e3), 'mA'],
          vi ? ['Mean', '\\bar I', fmt(clean(r.dc.x, r.iRms) * 1e6, 3), 'µA'] : ['Mean charge', '\\bar Q', fmt(clean(r.dc.x, r.iRms / r.frequency) * 1e9, 3), 'nC'],
        ]} />
        {!vi && <p className="note">This current is a smoothed derivative of the charge. Fast pulses are flattened, so <M>I</M>, <M>S</M> and <M>P/S</M> are approximate. The power is not affected.</p>}
      </Section>
    </>
  );
}

function CycleStatistics({ r }: { r: Result }) {
  const c = r.perCycle, cos = stats(c.phase.values.map((x) => Math.cos((x * Math.PI) / 180)));
  const rows: [string, { mean: number; std: number }, number, string][] = [
    ['P', c.power, 1, 'W'], ['E', c.energy, 1e3, 'mJ'], ['V_p', c.vPeak, 1e-3, 'kV'], ['V_\\mathrm{rms}', c.vRms, 1e-3, 'kV'], ['I_p', c.iPeak, 1e3, 'mA'],
    ['I_\\mathrm{rms}', c.iRms, 1e3, 'mA'], ['S', c.apparent, 1, 'VA'], ['\\varphi', c.phase, 1, '°'], ['\\cos\\varphi', cos, 1, ''], ['P/S', c.powerFactor, 1, ''],
  ];
  return (
    <Fold title="Cycle statistics">
      <table className="columns">
        <thead><tr><th /><th>Mean</th><th>Std. dev.</th><th /></tr></thead>
        <tbody>{rows.map(([s, v, k, u]) => <tr key={s}><td><M>{s}</M></td><td><Num>{fmt(v.mean * k)}</Num></td><td><Num>{fmtSpread(v.std * k, v.mean * k)}</Num></td><td>{u}</td></tr>)}</tbody>
      </table>
    </Fold>
  );
}

const EDGE = { offRise: ['Off, rising'], onRise: ['On, rising'], offFall: ['Off, falling'], onFall: ['On, falling'] };

function Circuit({ r }: { r: Result }) {
  const f = r.fit;
  if (!f) return <Section title="Equivalent circuit"><p className="note">Needs whole cycles. Change the window under Advanced.</p></Section>;
  const u = (x: number, k: number) => (f.resolved ? fmt(x * k) : '–');
  return (
    <>
      <Section title="Equivalent circuit">
        {!f.resolved && <p className="note warn">This loop is not a discharge parallelogram, so circuit values are withheld.</p>}
        <Readings rows={[
          ['Cell', 'C_\\mathrm{cell}', u(f.cCell, 1e12), 'pF'],
          ['Dielectric, effective', '\\zeta_\\mathrm{diel}', u(f.cDiel, 1e12), 'pF'],
          ['Gas gap', 'C_\\mathrm{gas}', u(f.cGas, 1e12), 'pF'],
          ['Burning voltage', 'U_b', u(f.ub, 1e-3), 'kV'],
          ['Minimum voltage', 'U_\\mathrm{min}', u(f.uMin, 1e-3), 'kV'],
          ['Transferred charge', 'Q_\\mathrm{tr}', u(f.qTrans, 1e9), 'nC'],
          ['Total charge', '\\Delta Q', fmt(f.dQ * 1e9), 'nC'],
        ]} />
      </Section>
      {f.resolved && f.partial && (
        <Section title="Partial surface discharging">
          {f.partial.alpha < 0 && <p className="note warn">The entered capacitance is below the measured plasma-on slope, which this model does not allow. Check the value, <M>C_m</M> and stray capacitance.</p>}
          <Readings rows={[['Not discharging', '\\alpha', fmt(f.partial.alpha, 3)], ['Discharging', '\\beta', fmt(f.partial.beta, 3)], ['Burning voltage', 'U_b', fmt(f.partial.ub / 1e3), 'kV'], ['Gas gap', 'C_\\mathrm{gas}', fmt(f.partial.cGas * 1e12), 'pF'], ['Transferred charge', 'Q_\\mathrm{tr}', fmt(f.partial.qTrans * 1e9), 'nC']]} />
        </Section>
      )}
      <Section title="Fitted edges">
        <table className="columns">
          <thead><tr><th>Edge</th><th><M>dQ/dV</M></th><th /><th><M>R^2</M></th></tr></thead>
          <tbody>{f.edges.map((e) => <tr key={e.id} className={e.r2 >= 0.98 ? '' : 'poor'}><td>{EDGE[e.id]}</td><td>{fmt(e.slope * 1e12)}</td><td>pF</td><td>{Number.isFinite(e.r2) ? e.r2.toFixed(4) : '–'}</td></tr>)}</tbody>
        </table>
      </Section>
      <Section title="Power comparison">
        <Readings rows={[
          [r.mode === 'qv' ? 'Cycle by cycle' : 'From current', r.mode === 'qv' ? 'f\\oint V\\,dQ' : 'f\\int VI\\,dt', fmt(r.power), 'W'],
          ['Averaged loop', 'P_\\mathrm{loop}', fmt(r.loopPower), 'W'],
          ['Parallelogram', 'P_\\mathrm{fit}', u(f.eManley * r.frequency, 1), 'W'],
        ]} />
      </Section>
    </>
  );
}

const TERM = { repeat: ['Repeatability', 's/\\sqrt{N}'], skew: ['Timing skew', '\\sigma_{\\Delta t}'], voltage: ['Voltage probe', '\\delta_V'], channel2: ['', ''], baseline: ['DC baseline', '\\Delta P_0'] };

function Uncertainty({ r }: { r: Result }) {
  const vi = r.mode === 'vi', b = r.budget;
  return (
    <>
      <Section title="Sensitivity to skew">
        <Readings rows={[
          ['Slope, per 10 ns', '|dP/d\\Delta t|', fmt(Math.abs(r.slope_W_per_10ns), 3), 'W'],
          ['Relative, per 10 ns', '', fmt(100 * Math.abs(r.slope_W_per_10ns / r.power), 3), '%'],
          ['At zero skew', 'P(0)', fmt(r.powerZeroSkew), 'W'],
          ['Zero crossing', '\\Delta t_0', r.zeroSkews_ns.length ? minus(r.zeroSkews_ns.reduce((a, c) => (Math.abs(c) < Math.abs(a) ? c : a)).toFixed(1)) : 'none', r.zeroSkews_ns.length ? 'ns' : ''],
        ]} />
      </Section>
      <Section title="Uncertainty budget">
        <table className="columns budget">
          <thead><tr><th>Source</th><th /><th><M>{'\\sigma\\;(\\mathrm W)'}</M></th><th>Share</th></tr></thead>
          <tbody>
            {b.rows.map((k) => {
              const [name, symbol] = k.id === 'channel2' ? [vi ? 'Current probe' : 'Capacitor, probe', vi ? '\\delta_I' : '\\delta_C'] : TERM[k.id];
              return (
                <tr key={k.id} title={`${k.label}, ${k.kind}: ${k.input}`}>
                  <td>{name}</td><td><M>{symbol}</M></td><td><Num>{fmtSpread(k.sigma, r.power, 2)}</Num></td>
                  <td>{(100 * k.share).toFixed(1)}%</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot><tr><td>Combined</td><td><M>{'\\sigma_P'}</M></td><td><Num>{fmt(b.sigma, 2)}</Num></td><td>{fmt(100 * b.relative, 2)}% of <M>P</M></td></tr></tfoot>
        </table>
        <p className="note">Repeatability is statistical. The other terms are systematic, so more cycles do not reduce them.</p>
      </Section>
    </>
  );
}

function Pulses({ r }: { r: Result }) {
  const d = r.pulses, pos = d.pulses.filter((p) => p.peak > 0), neg = d.pulses.filter((p) => p.peak < 0);
  const rows: [string, string, number, number, string][] = [
    ['Per cycle', 'n', d.positivePerCycle, d.negativePerCycle, ''],
    ['Mean peak', 'I_p', mean(pos.map((p) => p.peak)) * 1e3, mean(neg.map((p) => p.peak)) * 1e3, 'mA'],
    ['Mean charge', 'q', mean(pos.map((p) => p.charge)) * 1e9, mean(neg.map((p) => p.charge)) * 1e9, 'nC'],
    ['Per cycle', 'Q', (pos.reduce((s, p) => s + p.charge, 0) * 1e9) / r.cycles, (neg.reduce((s, p) => s + p.charge, 0) * 1e9) / r.cycles, 'nC'],
  ];
  return (
    <>
      <Section title="Pulses by polarity">
        <table className="columns pulses">
          <thead><tr><th /><th /><th>Positive</th><th>Negative</th><th /></tr></thead>
          <tbody>{rows.map(([n, s, a, b, u]) => <tr key={s}><td>{n}</td><td><M>{s}</M></td><td>{fmt(a, 3)}</td><td>{fmt(b, 3)}</td><td>{u}</td></tr>)}</tbody>
        </table>
      </Section>
      <Section title="Detection">
        <Readings rows={[
          ['Threshold', 'k\\,\\mathrm{MAD}', fmt(d.threshold * 1e3, 3), 'mA'], ['Noise', '\\mathrm{MAD}', fmt(d.mad * 1e3, 3), 'mA'],
          ['Displacement', 'C_\\mathrm{cell}', fmt(d.cDisp * 1e12), 'pF'],
        ]} />
        <p className="note">{{ fit: 'Capacitance taken from the Q–V fit.', user: 'Capacitance entered by hand.', regression: 'Capacitance from a regression of current on the voltage slope.' }[d.cSource]}
          {r.mode === 'qv' && ' The current is a smoothed derivative of the charge, so pulse peaks are underestimated.'}</p>
      </Section>
    </>
  );
}

const flagged = (c: Check) => c.status === 'warn' || c.status === 'fail';

function CheckItem({ check: c }: { check: Check }) {
  return (
    <details className={`check ${c.status}`}>
      <summary><span>{c.title}</span><span className="value">{c.value}</span><Chevron /></summary>
      <p><Prose>{c.message}</Prose></p>
    </details>
  );
}

function Checks({ checks }: { checks: Check[] }) {
  const bad = checks.filter(flagged), ok = checks.filter((c) => !flagged(c));
  return (
    <Section title="Data checks">
      {bad.map((c) => <CheckItem key={c.id} check={c} />)}
      {ok.length > 0 && (
        <details className="passed">
          <summary>{ok.length} {bad.length ? 'other ' : ''}checks passed<Chevron /></summary>
          {ok.map((c) => <CheckItem key={c.id} check={c} />)}
        </details>
      )}
    </Section>
  );
}

export function ResultsPanel({ result: r, view }: { result: Result | null; view: ViewId }) {
  const bad = r ? r.checks.filter(flagged) : [];
  return (
    <aside className="right" aria-label="Results">
      <h2>Results{r && <span className={`tally ${bad.some((c) => c.status === 'fail') ? 'fail' : bad.length ? 'warn' : ''}`}>{bad.length ? `${bad.length} to review` : 'Checks passed'}</span>}</h2>
      {r && (
        <>
          <Power r={r} />
          {view === 'overview' && <Waveform r={r} />}
          {view === 'lissajous' && <Circuit r={r} />}
          {view === 'skew' && <Uncertainty r={r} />}
          {view === 'pulses' && <Pulses r={r} />}
          <Checks checks={r.checks} />
          {view === 'overview' && r.cycles > 1 && <CycleStatistics r={r} />}
        </>
      )}
    </aside>
  );
}
