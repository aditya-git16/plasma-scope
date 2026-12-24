import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Result } from '../core/analysis';
import { assumedSetting, type Assumption, type Mapping } from '../core/mapping';
import { sampleList } from '../core/samples';
import { defaultParams, type AnalysisParams } from '../core/types';
import { ask, latestOnly } from '../workers/client';
import type { FileInfo } from '../workers/protocol';

/** Screen requested in the address, such as `#view=skew&sample=capacitive`. The guide links this way. */
export const requested = new URLSearchParams(typeof location === 'undefined' ? '' : location.hash.slice(1));

export type ViewId = 'overview' | 'lissajous' | 'skew' | 'pulses' | 'batch';

/** Settings that describe one record rather than the measurement setup. */
const perRecord: Partial<AnalysisParams> = { firstCycle: null, lastCycle: null, freqOverride_kHz: null, window: 'cycles', edges: null, skew_ns: 0, cCell_pF: null };

export interface Workbench {
  file: FileInfo | null;
  mapping: Mapping | null;
  params: AnalysisParams;
  result: Result | null;
  /** Increases with every result, so charts know when to fetch new samples. */
  revision: number;
  span: [number, number];
  /** Visible time range (s). */
  range: [number, number];
  elapsed: number;
  error: string | null;
  loading: boolean;
  setRange(r: [number, number]): void;
  setMapping(m: Mapping): void;
  setParams(p: Partial<AnalysisParams>): void;
  /** Values the numbers rest on that neither the file nor the user has given. */
  unconfirmed: Assumption[];
  confirm(): void;
  /** One file, or several files that each hold one channel of the same record. */
  openFiles(f: File[], format?: string): Promise<void>;
  openSample(id: string): Promise<void>;
  reparse(format: string): Promise<void>;
  applyRecipe(mapping: Mapping, params: AnalysisParams, unconfirmed: Assumption['id'][]): void;
}

const every: Assumption['id'][] = ['channel2', 'gain', 'cm', 'dt', 'attenuation', 'joined', 'tolerances'];
const tolerances = (p: AnalysisParams) => JSON.stringify([p.sigmaSkew_ns, p.tolV_pct, p.tolI_pct]);
const starting: Assumption = {
  id: 'tolerances',
  message: `The ± uses starting tolerances, not yours: ${defaultParams.sigmaSkew_ns} ns timing, ${defaultParams.tolV_pct} % voltage and ${defaultParams.tolI_pct} % channel 2. Set them under Skew and uncertainty.`,
};

const signature = (f: FileInfo) => JSON.stringify([f.format, f.columns.map((c) => [c.name, c.unit])]);

export function useWorkbench(): Workbench {
  const [file, setFile] = useState<FileInfo | null>(null);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [params, setAll] = useState<AnalysisParams>(defaultParams);
  const [out, setOut] = useState<{ result: Result | null; revision: number; span: [number, number]; elapsed: number }>({ result: null, revision: 0, span: [0, 1], elapsed: 0 });
  const [range, setRange] = useState<[number, number]>([0, 1]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true), [confirmed, setConfirmed] = useState<Assumption['id'][]>([]);
  const fresh = useRef(true); // the next result belongs to a newly opened record

  const analyze = useMemo(() => latestOnly(async (m: Mapping, p: AnalysisParams) => {
    try {
      const { result, span, elapsed_ms } = await ask({ type: 'analyze', mapping: m, params: p });
      setOut((o) => ({ result, revision: o.revision + 1, span, elapsed: elapsed_ms }));
      if (fresh.current) {
        fresh.current = false;
        const b = result.bounds_s;
        setRange(result.windowed ? [b[0], b[Math.min(4, b.length - 1)]] : span);
      }
      setError(null);
    } catch (e) {
      setError((e as Error).message);
      setOut((o) => ({ ...o, result: null }));
    }
  }), []);

  useEffect(() => { if (file && mapping) analyze(mapping, params); }, [analyze, file, mapping, params]);

  const previous = useRef<{ file: FileInfo; mapping: Mapping } | null>(null);
  previous.current = file && mapping ? { file, mapping } : null;

  const accept = useCallback((job: Promise<FileInfo>) => {
    setLoading(true);
    return job.then((f) => {
      const old = previous.current;
      // Consecutive files with the same columns keep the probe setup already entered.
      const same = !f.sample && old && !old.file.sample && signature(old.file) === signature(f);
      const m = same ? old.mapping : f.mapping;
      fresh.current = true;
      setError(null);
      setFile(f);
      setMapping(m);
      // Tolerances belong to the probes, so confirming them outlasts the record.
      if (!same) setConfirmed((c) => c.filter((id) => id === 'tolerances'));
      // A different setup starts from the defaults, so nothing entered for another reactor carries over.
      setAll((p) => (same ? { ...p, ...perRecord } : {
        ...defaultParams, sigmaSkew_ns: p.sigmaSkew_ns, tolV_pct: p.tolV_pct, tolI_pct: p.tolI_pct, ...(f.sample?.params ?? { mode: f.mode }),
      }));
    }).catch((e: Error) => setError(e.message)).finally(() => setLoading(false));
  }, []);

  const openSample = useCallback((id: string) => accept(ask({ type: 'sample', id })), [accept]);
  const openFiles = useCallback(async (list: File[], format = 'auto') => {
    const files = await Promise.all(list.map(async (f) => ({ name: f.name, buffer: await f.arrayBuffer() })));
    await accept(ask({ type: 'open', files, format }, files.map((f) => f.buffer)));
  }, [accept]);
  const reparse = useCallback((format: string) => accept(ask({ type: 'reparse', format })), [accept]);

  useEffect(() => { void openSample(sampleList.find((s) => s.id === requested.get('sample'))?.id ?? 'lissajous'); }, [openSample]);

  const setParams = useCallback((p: Partial<AnalysisParams>) => setAll((old) => {
    const n = { ...old, ...p };
    n.skew_ns = Math.max(-n.skewRange_ns, Math.min(n.skewRange_ns, n.skew_ns));
    // Hand-placed edge windows refer to one waveform on one mode.
    if (p.mode && p.mode !== old.mode) n.edges = null;
    return n;
  }), []);
  const applyRecipe = useCallback((m: Mapping, p: AnalysisParams, open: Assumption['id'][]) => { setMapping(m); setAll(p); setConfirmed(every.filter((id) => !open.includes(id))); }, []);
  const confirm = useCallback(() => setConfirmed(every), []);
  const unconfirmed = useMemo(() => {
    if (!file || !mapping || file.sample) return [];
    const list = file.assumed.filter((a) => assumedSetting(a.id, mapping) === assumedSetting(a.id, file.mapping));
    if (tolerances(params) === tolerances(defaultParams)) list.push(starting);
    return list.filter((a) => !confirmed.includes(a.id));
  }, [file, mapping, params, confirmed]);

  return {
    file, mapping, params, ...out, range, error, loading, setRange, setMapping, setParams, unconfirmed, confirm, openFiles, openSample, reparse, applyRecipe,
  };
}
