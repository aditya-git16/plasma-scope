import { useEffect, useRef, useState } from 'react';
import { M, Prose } from './math';

type Block = string | { eq: string } | { table: [string, string, string][] };
interface Chapter { id: string; title: string; body: Block[] }

const CHAPTERS: Chapter[] = [
  {
    id: 'record', title: 'From record to whole cycles',
    body: [
      'An oscilloscope record holds the applied voltage $V(t)$ and a second channel: either the current $I(t)$, or the voltage $V_m(t)$ across a monitor capacitor $C_m$ in series with the reactor. The capacitor carries the reactor charge, so',
      { eq: 'Q(t)=C_m\\,V_m(t).' },
      'The fundamental frequency $f$ comes from the peak of a Hann-windowed Fourier transform. Whole periods $T=1/f$ are then cut at the zero crossings of the low-passed voltage. Crossings are interpolated between samples. Integrating a fraction of a period would bias the power, most of all when the load is nearly capacitive.',
    ],
  },
  {
    id: 'power', title: 'Discharge power',
    body: [
      'The energy delivered in one period and the average power are',
      { eq: 'E=\\int_{t_0}^{t_0+T}V(t)\\,I(t)\\,dt=\\oint V\\,dQ,\\qquad P=f\\,E.' },
      'Both integrals use the trapezoidal rule. The apparent power and the power factor are',
      { eq: 'S=V_\\mathrm{rms}\\,I_\\mathrm{rms},\\qquad \\mathrm{PF}=\\frac{P}{S}.' },
      'The phase $\\varphi$ is that of the current relative to the voltage at the fundamental, and is positive when the current leads. For pure sine waves $P/S=\\cos\\varphi$. Current pulses add harmonics that raise $I_\\mathrm{rms}$. If the voltage stays sinusoidal they carry no net power, so $P/S$ then falls below $\\cos\\varphi$.',
    ],
  },
  {
    id: 'loop', title: 'The charge–voltage loop',
    body: [
      'Take the gas gap as a capacitance $C_\\mathrm{gas}$ in series with the dielectric $C_\\mathrm{diel}$. While the plasma is off, the cell responds with the series value. While it is on, the gap voltage stays at the burning voltage $U_b$ and only the dielectric charges:',
      { eq: '\\frac{dQ}{dV}=\\begin{cases}C_\\mathrm{cell}=\\dfrac{C_\\mathrm{gas}\\,C_\\mathrm{diel}}{C_\\mathrm{gas}+C_\\mathrm{diel}} & \\text{plasma off}\\\\[2ex] C_\\mathrm{diel} & \\text{plasma on.}\\end{cases}' },
      'The loop is therefore a parallelogram. Each of its four edges is fitted by least squares. The two plasma-on edges lie $2U_b$ apart in voltage, and the slopes give',
      { eq: 'C_\\mathrm{gas}=\\frac{C_\\mathrm{cell}\\,C_\\mathrm{diel}}{C_\\mathrm{diel}-C_\\mathrm{cell}},\\qquad U_\\mathrm{min}=\\frac{U_b}{1-C_\\mathrm{cell}/C_\\mathrm{diel}}.' },
      'Here $U_\\mathrm{min}$ is the smallest voltage amplitude that sustains the discharge. If the plasma-off edges lie $\\Delta Q_\\mathrm{off}$ apart in charge, the charge that crosses the gas in each half-cycle is',
      { eq: 'Q_\\mathrm{tr}=\\frac{\\Delta Q_\\mathrm{off}}{1-C_\\mathrm{cell}/C_\\mathrm{diel}},' },
      'and the area of the parallelogram is',
      { eq: 'E=4\\,C_\\mathrm{diel}\\,U_b\\,(V_0-U_\\mathrm{min})=2\\,U_b\\,Q_\\mathrm{tr}.' },
      'The voltage probe normally reads the reactor and the monitor capacitor together. The power is still exact, because $\\oint V_m\\,dQ=0$ over a closed loop. Each fitted slope is low by the fraction $C/C_m$, with $C$ the capacitance it measures, so choose $C_m$ at least a hundred times larger than $C_\\mathrm{diel}$. A stray capacitance $C_p$ parallel to the reactor adds to both slopes and also leaves the power unchanged, but it biases $C_\\mathrm{gas}$, $U_\\mathrm{min}$ and $Q_\\mathrm{tr}$. Neither effect is corrected.',
      'A lossy load without a discharge traces an ellipse. If an ellipse describes the loop better than four edges do, the circuit values are withheld.',
    ],
  },
  {
    id: 'partial', title: 'Partial surface discharging',
    body: [
      'If the plasma covers only part of the electrode, the measured plasma-on slope $\\zeta_\\mathrm{diel}$ falls below the true $C_\\mathrm{diel}$. With the true value known, the fractions that do not and do discharge are [1]',
      { eq: '\\alpha=\\frac{C_\\mathrm{diel}-\\zeta_\\mathrm{diel}}{C_\\mathrm{diel}-C_\\mathrm{cell}},\\qquad \\beta=1-\\alpha,' },
      'and the burning voltage read from the loop is corrected to',
      { eq: 'U_b^\\mathrm{corr}=U_b\\;\\frac{1-C_\\mathrm{cell}/C_\\mathrm{diel}}{1-C_\\mathrm{cell}/\\zeta_\\mathrm{diel}}.' },
      'The gap capacitance and the transferred charge follow from the equations of the previous section with the true $C_\\mathrm{diel}$ in place of the measured slope. $U_\\mathrm{min}$ and $E$ do not change. Without the true value, partial coverage makes $C_\\mathrm{gas}$ and $Q_\\mathrm{tr}$ too large and $U_b$ too small.',
    ],
  },
  {
    id: 'skew', title: 'Timing skew',
    body: [
      'Probes and cables delay the two channels differently. Let $\\Delta t$ be the delay of the second channel. It is removed by shifting that channel with four-point cubic interpolation, so the shift need not be a whole number of samples:',
      { eq: 'I_\\mathrm{corr}(t)=I(t+\\Delta t).' },
      'For sine waves the consequence is exact:',
      { eq: 'P(\\Delta t)=S\\cos(\\varphi+2\\pi f\\,\\Delta t),\\qquad \\left|\\frac{dP}{d\\Delta t}\\right|=2\\pi f\\,S\\,\\left|\\sin(\\varphi+2\\pi f\\,\\Delta t)\\right|.' },
      'Near $\\varphi=90^\\circ$ the power is smallest while its slope is largest. At $f=20\\ \\mathrm{kHz}$, $S=100\\ \\mathrm{VA}$ and $\\varphi=89^\\circ$, a skew of only $10\\ \\mathrm{ns}$ changes the power by $7.2\\,\\%$. The plotted curve is computed from the recorded waveforms, not from this formula.',
    ],
  },
  {
    id: 'uncertainty', title: 'Uncertainty',
    body: [
      'Independent terms are combined in quadrature:',
      { eq: '\\sigma_P^2=\\frac{s^2}{N}+\\left[\\frac{P(\\Delta t+\\sigma_{\\Delta t})-P(\\Delta t-\\sigma_{\\Delta t})}{2}\\right]^2+(P\\,\\delta_V)^2+(P\\,\\delta_{I,C})^2+(\\Delta P_0)^2.' },
      { table: [
        ['s', 'Standard deviation of the power between cycles', 'statistical'],
        ['\\sigma_{\\Delta t}', 'Uncertainty of the channel timing', 'systematic'],
        ['\\delta_V', 'Relative tolerance of the voltage probe', 'systematic'],
        ['\\delta_{I,C}', 'Relative tolerance of the current probe, or of the monitor capacitor and its probe together', 'systematic'],
        ['\\Delta P_0', 'Change in power when the mean is subtracted', 'systematic'],
      ] },
      'The tolerances shown at first are starting values, not properties of your probes. Replace them with your own. They are read as one standard deviation. Divide a datasheet limit by $\\sqrt3$ if you treat it as a uniform bound. Probe bandwidth, frequency-dependent gain and stray capacitance are not included. The circuit values carry no uncertainty yet: only the power does.',
    ],
  },
  {
    id: 'pulses', title: 'Microdischarges',
    body: [
      'Subtracting the displacement current of the cell leaves the conduction current:',
      { eq: 'I_\\mathrm{cond}(t)=I(t)-C_\\mathrm{cell}\\,\\frac{dV}{dt}.' },
      'A pulse is a run in which $I_\\mathrm{cond}$ departs from its median by more than $k$ median absolute deviations. Its charge $q=\\int I_\\mathrm{cond}\\,dt$ is integrated outward from the peak until the current falls to $5\\,\\%$ of the peak or to twice the noise level. This is the charge in the external circuit. The charge that crosses the gas is larger by $1/(1-C_\\mathrm{cell}/C_\\mathrm{diel})$.',
    ],
  },
];

const REFERENCES = [
  ['A. V. Pipa and R. Brandenburg, “The equivalent circuit approach for the electrical diagnostics of dielectric barrier discharges: the classical theory and recent developments,” Atoms 7, 14 (2019).', 'https://doi.org/10.3390/atoms7010014'],
  ['F. J. J. Peeters and M. C. M. van de Sanden, “The influence of partial surface discharging on the electrical characterization of DBDs,” Plasma Sources Sci. Technol. 24, 015016 (2015).', 'https://doi.org/10.1088/0963-0252/24/1/015016'],
];

export function Theory({ onClose }: { onClose: () => void }) {
  const page = useRef<HTMLDivElement>(null), [active, setActive] = useState(CHAPTERS[0].id);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [onClose]);
  const go = (id: string) => page.current!.querySelector(`#theory-${id}`)!.scrollIntoView({ block: 'start' });
  const track = () => {
    const passed = CHAPTERS.filter((c) => page.current!.querySelector(`#theory-${c.id}`)!.getBoundingClientRect().top < 140);
    setActive((passed.at(-1) ?? CHAPTERS[0]).id);
  };
  return (
    <div className="reader" ref={page} onScroll={track}>
      <header><button type="button" className="back" onClick={onClose} autoFocus>Back to the workbench</button></header>
      <div className="paper">
        <nav aria-label="Contents" className="contents">
          <ol>{CHAPTERS.map((c, k) => <li key={c.id}><button type="button" aria-current={c.id === active || undefined} onClick={() => go(c.id)}><span>{k + 1}</span><span>{c.title}</span></button></li>)}</ol>
        </nav>
        <article className="manuscript">
          <h1>Electrical diagnostics of barrier discharges</h1>
          <p className="byline">The equations PlasmaScope evaluates, and what they assume</p>
          {CHAPTERS.map((c, k) => (
            <section key={c.id} id={`theory-${c.id}`}>
              <h2><span>{k + 1}</span>{c.title}</h2>
              {c.body.map((b, j) => typeof b === 'string' ? <p key={j}><Prose>{b}</Prose></p>
                : 'eq' in b ? <M key={j} display>{b.eq}</M>
                  : <table key={j}><tbody>{b.table.map(([s, t, u]) => <tr key={s}><td><M>{s}</M></td><td>{t}</td><td>{u}</td></tr>)}</tbody></table>)}
            </section>
          ))}
          <section>
            <h2>References</h2>
            <ol className="references">{REFERENCES.map(([t, url], k) => <li key={url}><span>[{k + 1}]</span><span>{t} <a href={url} target="_blank" rel="noreferrer">{url.replace('https://', '')}</a></span></li>)}</ol>
          </section>
        </article>
      </div>
    </div>
  );
}
