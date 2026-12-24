import { useEffect, useId, useState, type ReactNode } from 'react';
import { Chevron, M } from './math';

interface NumberProps {
  label: string;
  /** LaTeX symbol beside the label. */
  symbol?: string;
  value: number | null;
  onChange: (x: number | null) => void;
  unit?: string;
  min?: number;
  max?: number;
  /** Shown when empty; also makes an empty field valid. */
  placeholder?: string;
  title?: string;
  /** Adds a slider with this step. */
  slider?: { min: number; max: number; step: number };
}

/** One inspector row: name, symbol, number, unit. Valid keystrokes apply at once; invalid text reverts. */
export function NumberField({ label, symbol, value, onChange, unit, min, max, placeholder, title, slider }: NumberProps) {
  const id = useId(), [text, setText] = useState(value === null ? '' : String(value));
  useEffect(() => {
    setText((t) => (value === null ? (t.trim() === '' ? t : '') : Number(t) === value && t !== '' ? t : String(+value.toPrecision(6))));
  }, [value]);
  const parse = (t: string): number | null | undefined => {
    if (t.trim() === '') return placeholder !== undefined ? null : undefined;
    const x = Number(t);
    return Number.isFinite(x) && (min === undefined || x >= min) && (max === undefined || x <= max) ? x : undefined;
  };
  const invalid = parse(text) === undefined;
  return (
    <div className="property" title={title}>
      <label htmlFor={id}>{label}{symbol && <M>{symbol}</M>}</label>
      <input
        id={id} type="text" inputMode="decimal" value={text} placeholder={placeholder} aria-invalid={invalid} onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => { setText(e.target.value); const x = parse(e.target.value); if (x !== undefined) onChange(x); }}
        onBlur={() => { if (invalid) setText(value === null ? '' : String(value)); }}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      />
      <span className="units">{unit}</span>
      {slider && <input type="range" aria-label={`${label} slider`} {...slider} value={value ?? 0} onChange={(e) => onChange(+e.target.value)} />}
    </div>
  );
}

export function SelectField<T extends string | number>({ label, symbol, value, options, onChange }: {
  label: string; symbol?: string; value: T; options: { value: T; label: string; disabled?: boolean }[]; onChange: (x: T) => void;
}) {
  const id = useId();
  return (
    <div className="property wide">
      <label htmlFor={id}>{label}{symbol && <M>{symbol}</M>}</label>
      <span className="pick">
        <select id={id} value={String(value)} onChange={(e) => onChange(options.find((o) => String(o.value) === e.target.value)!.value)}>
          {options.map((o) => <option key={String(o.value)} value={String(o.value)} disabled={o.disabled}>{o.label}</option>)}
        </select>
        <Chevron />
      </span>
    </div>
  );
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (x: boolean) => void }) {
  return <label className="toggle"><span>{label}</span><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /></label>;
}

export function Section({ title, children }: { title: ReactNode; children: ReactNode }) {
  return <section><h3>{title}</h3>{children}</section>;
}

export function Fold({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) {
  return <details className="fold" open={open}><summary>{title}<Chevron /></summary><div>{children}</div></details>;
}

/** A formatted number, with any exponent set as a power of ten. */
export function Num({ children: s }: { children: string }) {
  const [m, e] = s.split('e');
  return e === undefined ? s : <>{m}×10<sup>{e.replace('+', '')}</sup></>;
}

export type Reading = [name: string, symbol: string, value: string, unit?: string];

/** Name, symbol, value and unit in fixed columns. */
export function Readings({ rows }: { rows: (Reading | null | false)[] }) {
  return (
    <table className="readings">
      <tbody>
        {rows.filter((r): r is Reading => !!r).map(([name, symbol, value, unit]) => (
          <tr key={name}><th scope="row">{name}</th><td>{symbol && <M>{symbol}</M>}</td><td><Num>{value}</Num></td><td>{unit}</td></tr>
        ))}
      </tbody>
    </table>
  );
}
