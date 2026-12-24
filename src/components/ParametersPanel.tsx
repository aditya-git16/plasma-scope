import { useRef } from 'react';
import type { CurrentMap, Mapping } from '../core/mapping';
import { defaultParams, type EdgeId, type EdgeWindows } from '../core/types';
import { parsers } from '../parsers/detect';
import { Fold, NumberField, Section, SelectField, Toggle } from './fields';
import { fmt } from './format';
import { M } from './math';
import type { ViewId, Workbench } from './useWorkbench';

const units = (...u: string[]) => u.map((x) => ({ value: x, label: x }));

function Channels({ bench }: { bench: Workbench }) {
  const { mapping: map, setMapping } = bench, file = bench.file!;
  if (!map) return null;
  const cols = file.columns.map((c, k) => ({ value: k, label: c.unit ? `${c.name} (${c.unit})` : c.name })), none = { value: -1, label: 'Not recorded' };
  const set = (m: Partial<Mapping>) => setMapping({ ...map, ...m }), setI = (p: Partial<CurrentMap>) => set({ i: { ...map.i!, ...p } });
  const unitOf = (c: number, end: string, other: string) => (file.columns[c].unit.endsWith(end) ? file.columns[c].unit : other);
  return (
    <>
      <h4>Time <M>t</M></h4>
      <SelectField
        label="Column" value={map.time.kind === 'column' ? map.time.column : -1} options={[...cols, { value: -1, label: 'Fixed interval' }]}
        onChange={(c) => set({ time: c < 0 ? { kind: 'uniform', dt_ns: +((file.metaDt ?? 1e-8) * 1e9).toPrecision(8) } : { kind: 'column', column: c, unit: unitOf(c, 's', 's') } })}
      />
      {map.time.kind === 'column'
        ? <SelectField label="Unit" value={map.time.unit} options={units('s', 'ms', 'µs', 'ns')} onChange={(unit) => set({ time: { kind: 'column', column: (map.time as { column: number }).column, unit } })} />
        : <NumberField label="Interval" symbol="\Delta t_s" unit="ns" min={1e-6} value={map.time.dt_ns} onChange={(x) => x !== null && set({ time: { kind: 'uniform', dt_ns: x } })} />}

      <h4>Applied voltage <M>V(t)</M></h4>
      <SelectField label="Column" value={map.v.column} options={cols} onChange={(column) => set({ v: { ...map.v, column } })} />
      <SelectField label="Unit" value={map.v.unit} options={units('kV', 'V', 'mV')} onChange={(unit) => set({ v: { ...map.v, unit } })} />
      <NumberField label="Attenuation" unit=": 1" min={1e-6} value={map.v.attenuation} onChange={(x) => x !== null && set({ v: { ...map.v, attenuation: x } })} title="Multiplies the recorded voltage. Use 1 if the oscilloscope already applied the probe factor, 1000 for an uncorrected 1000:1 probe." />
      <Toggle label="Invert" checked={map.v.invert} onChange={(invert) => set({ v: { ...map.v, invert } })} />

      <h4>Current <M>I(t)</M></h4>
      <SelectField
        label="Column" value={map.i?.column ?? -1} options={[none, ...cols]}
        onChange={(c) => {
          const unit = file.columns[c]?.unit || 'V';
          set({ i: c < 0 ? null : { conversion: unit.endsWith('A') ? 'direct' : 'gain', value: 1, invert: false, ...map.i, column: c, unit } });
        }}
      />
      {map.i && (
        <>
          <SelectField label="Unit" value={map.i.unit} options={units('A', 'mA', 'µA', 'V', 'mV')} onChange={(unit) => setI({ unit, conversion: unit.endsWith('A') ? 'direct' : map.i!.conversion === 'direct' ? 'gain' : map.i!.conversion })} />
          {!map.i.unit.endsWith('A') && <SelectField label="Sensor" value={map.i.conversion} options={[{ value: 'gain', label: 'Current probe' }, { value: 'shunt', label: 'Shunt resistor' }]} onChange={(conversion) => setI({ conversion })} />}
          {map.i.conversion === 'gain' && <NumberField label="Probe factor" unit="A/V" min={1e-9} value={map.i.value} onChange={(x) => x !== null && setI({ value: x })} title="Amperes per volt: a 0.1 V/A current monitor is 10 A/V." />}
          {map.i.conversion === 'shunt' && <NumberField label="Resistance" symbol="R_s" unit="Ω" min={1e-9} value={map.i.value} onChange={(x) => x !== null && setI({ value: x })} />}
          <Toggle label="Invert" checked={map.i.invert} onChange={(invert) => setI({ invert })} />
        </>
      )}

      <h4>Monitor capacitor <M>V_m(t)</M></h4>
      <SelectField
        label="Column" value={map.m?.column ?? -1} options={[none, ...cols]}
        onChange={(c) => set({ m: c < 0 ? null : { attenuation: 1, cm_nF: 10, invert: false, ...map.m, column: c, unit: unitOf(c, 'V', 'V') } })}
      />
      {map.m && (
        <>
          <SelectField label="Unit" value={map.m.unit} options={units('kV', 'V', 'mV')} onChange={(unit) => set({ m: { ...map.m!, unit } })} />
          <NumberField label="Attenuation" unit=": 1" min={1e-6} value={map.m.attenuation} onChange={(x) => x !== null && set({ m: { ...map.m!, attenuation: x } })} />
          <Toggle label="Invert" checked={map.m.invert} onChange={(invert) => set({ m: { ...map.m!, invert } })} />
        </>
      )}
      {!map.i && !map.m && <p className="note fail">Assign a current or a monitor-capacitor column.</p>}
    </>
  );
}

const EDGES: { id: EdgeId; name: string }[] = [
  { id: 'offRise', name: 'Plasma off, rising' }, { id: 'onRise', name: 'Plasma on, rising' }, { id: 'offFall', name: 'Plasma off, falling' }, { id: 'onFall', name: 'Plasma on, falling' },
];

export function ParametersPanel({ bench, view, onFold }: { bench: Workbench; view: ViewId; onFold: () => void }) {
  const input = useRef<HTMLInputElement>(null), { file, mapping, params, setParams, setMapping, result } = bench;
  const n = result?.availableCycles ?? 1, R = params.skewRange_ns, vi = params.mode === 'vi', T_ns = result ? 1e9 / result.frequency : NaN;
  const fit = result?.fit, windows = fit ? (Object.fromEntries(fit.edges.map((e) => [e.id, e.window])) as EdgeWindows) : null;
  const reset = () => {
    const { mode, window, freqOverride_kHz } = params;
    setParams({ ...defaultParams, mode, window, freqOverride_kHz });
  };
  return (
    <aside aria-label="Parameters">
      <h2>Parameters<span><button type="button" onClick={reset}>Defaults</button><button type="button" aria-expanded onClick={onFold}>Hide</button></span></h2>
      <section hidden={view === 'batch'}>
        <button type="button" className="open" onClick={() => input.current!.click()}>Drop CSV files, or browse</button>
        <input ref={input} id="file-input" type="file" multiple accept=".csv,.tsv,.txt,.dat" hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; if (f.length) void bench.openFiles(f); e.target.value = ''; }} />
      </section>

      <Section title="Measurement">
        <SelectField
          label="Power from" value={params.mode} onChange={(mode) => setParams({ mode })}
          options={[{ value: 'vi', label: 'Current, V–I', disabled: !mapping?.i }, { value: 'qv', label: 'Charge, Q–V', disabled: !mapping?.m }]}
        />
        {mapping?.m && <NumberField label="Capacitance" symbol="C_m" unit="nF" min={1e-6} value={mapping.m.cm_nF} onChange={(x) => x !== null && setMapping({ ...mapping, m: { ...mapping.m!, cm_nF: x } })} title="Monitor capacitor in series with the reactor." />}
        <NumberField label="Timing skew" symbol="\Delta t" unit="ns" min={-R} max={R} value={params.skew_ns} onChange={(x) => x !== null && setParams({ skew_ns: x })} slider={{ min: -R, max: R, step: R / 500 }} title="Delay of channel 2 that is removed from the record." />
      </Section>

      {view === 'skew' && (
        <Section title="Tolerances, one standard deviation">
          <NumberField label="Timing" symbol="\sigma_{\Delta t}" unit="ns" min={0} value={params.sigmaSkew_ns} onChange={(x) => x !== null && setParams({ sigmaSkew_ns: x })} />
          <NumberField label="Voltage probe" symbol="\delta_V" unit="%" min={0} value={params.tolV_pct} onChange={(x) => x !== null && setParams({ tolV_pct: x })} />
          <NumberField label={vi ? 'Current probe' : 'Capacitor and its probe'} symbol={vi ? '\\delta_I' : '\\delta_C'} unit="%" min={0} value={params.tolI_pct} onChange={(x) => x !== null && setParams({ tolI_pct: x })} />
        </Section>
      )}
      {view === 'pulses' && (
        <Section title="Pulse detection">
          <NumberField label="Threshold" symbol="k" unit="MAD" min={1} value={params.spikeK} onChange={(x) => x !== null && setParams({ spikeK: x })} title="Multiple of the median absolute deviation." />
          <NumberField label="Separation" symbol="\tau" unit="ns" min={0} value={params.spikeSep_ns} onChange={(x) => x !== null && setParams({ spikeSep_ns: x })} title="Pulses of equal sign closer than this are counted as one." />
          <NumberField label="Capacitance" symbol="C_\mathrm{cell}" unit="pF" min={0} placeholder={result ? fmt(result.pulses.cDisp * 1e12) : 'auto'} value={params.cCell_pF} onChange={(x) => setParams({ cCell_pF: x })} title="Sets the displacement current. Empty uses the fitted value." />
        </Section>
      )}
      {view === 'lissajous' && (
        <Section title="Dielectric">
          <NumberField label="Known value" symbol="C_\mathrm{diel}" unit="pF" min={1e-6} placeholder="none" value={params.cDielTrue_pF} onChange={(x) => setParams({ cDielTrue_pF: x })} title="True dielectric capacitance. Corrects the burning voltage, gap capacitance and transferred charge when the plasma does not cover the whole electrode." />
        </Section>
      )}

      {params.window === 'cycles' && (
        <Section title="Averaging">
          <NumberField label="First cycle" symbol="n_1" min={1} max={n} placeholder="1" value={params.firstCycle} onChange={(x) => setParams({ firstCycle: x === null ? null : Math.round(x) })} />
          <NumberField label="Last cycle" symbol="n_2" min={1} max={n} placeholder={String(n)} value={params.lastCycle} onChange={(x) => setParams({ lastCycle: x === null ? null : Math.round(x) })} />
          <Toggle label="Subtract mean" checked={params.subtractMean} onChange={(subtractMean) => setParams({ subtractMean })} />
        </Section>
      )}

      {view === 'lissajous' && windows && (
        <Fold title="Edge windows">
          <p className="note">Drag the handles on the loop, or type voltages in kV.</p>
          {EDGES.map(({ id, name }) => (
            <div className="property window" key={id}>
              <span>{name}</span>
              {([0, 1] as const).map((k) => (
                <input key={k} type="number" step={0.05} aria-label={`${name} ${k ? 'to' : 'from'}`} value={+(windows[id][k] / 1e3).toFixed(2)} onChange={(e) => {
                  if (e.target.value === '') return;
                  const w: [number, number] = [...windows[id]];
                  w[k] = +e.target.value * 1e3;
                  if (w[0] < w[1]) setParams({ edges: { ...windows, [id]: w } });
                }} />
              ))}
            </div>
          ))}
          <button type="button" className="link" disabled={fit!.auto} onClick={() => setParams({ edges: null })}>Fit automatically</button>
        </Fold>
      )}
      {file && (
        <Fold title="Channels and probes" key={`${file.name}${file.sample?.id}`} open={!file.sample}><Channels bench={bench} /></Fold>
      )}
      <Fold title="Advanced">
        <SelectField label="Window" value={params.window} options={[{ value: 'cycles', label: 'Whole cycles' }, { value: 'record', label: 'Full record' }]} onChange={(window) => setParams({ window, edges: null })} />
        <NumberField label={params.window === 'cycles' ? 'Frequency hint' : 'Repetition rate'} symbol="f" unit="kHz" min={1e-6} placeholder="auto" value={params.freqOverride_kHz} onChange={(x) => setParams({ freqOverride_kHz: x })} />
        <NumberField label="Skew range" symbol="\pm" unit="ns" min={1} max={20000} value={R} onChange={(x) => x !== null && setParams({ skewRange_ns: x })} />
        <NumberField label="Smooth" symbol="dV/dt" unit="ns" min={0} placeholder={fmt(T_ns / 100, 3)} value={params.dvSmooth_ns} onChange={(x) => setParams({ dvSmooth_ns: x })} title="Two-pass moving average before differentiating. Empty uses 1 % of a period." />
        {!vi && <NumberField label="Smooth" symbol="dQ/dt" unit="ns" min={0} placeholder={fmt(T_ns / 400, 3)} value={params.dqSmooth_ns} onChange={(x) => setParams({ dqSmooth_ns: x })} title="Used only to derive a current from the monitor capacitor. Empty uses 0.25 % of a period." />}
      </Fold>
      {file && (
        <Fold title="Source file">
          {!file.sample && <SelectField label="Format" value={file.format} onChange={(f) => void bench.reparse(f)} options={parsers.map((p) => ({ value: p.id, label: p.label }))} />}
          <pre>{file.preview.slice(0, 12).join('\n')}</pre>
        </Fold>
      )}
    </aside>
  );
}
