import type { Replies, Request } from './protocol';

const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });
const waiting = new Map<number, { ok: (x: never) => void; no: (e: Error) => void }>();
let next = 0;

worker.onmessage = ({ data }: MessageEvent<{ id: number; ok?: never; error?: string }>) => {
  const w = waiting.get(data.id);
  waiting.delete(data.id);
  if (data.error !== undefined) w?.no(new Error(data.error));
  else w?.ok(data.ok!);
};
worker.onerror = (e) => {
  for (const w of waiting.values()) w.no(new Error(e.message || 'The analysis worker stopped.'));
  waiting.clear();
};

export function ask<R extends Request>(request: R, transfer: Transferable[] = []): Promise<Replies[R['type']]> {
  return new Promise((ok, no) => {
    waiting.set(++next, { ok: ok as (x: never) => void, no });
    worker.postMessage({ id: next, request }, transfer);
  });
}

/** Run one job at a time; while busy keep only the newest request. Keeps sliders responsive. */
export function latestOnly<A extends unknown[]>(job: (...args: A) => Promise<void>): (...args: A) => void {
  let busy = false, pending: A | null = null;
  const run = async (...args: A) => {
    if (busy) { pending = args; return; }
    busy = true;
    await job(...args);
    busy = false;
    if (pending) { const p = pending; pending = null; void run(...p); }
  };
  return (...args) => void run(...args);
}
