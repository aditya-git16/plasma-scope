import type { Table } from './common';

export const TIME_SCALE: Record<string, number> = { s: 1, ms: 1e-3, 'µs': 1e-6, ns: 1e-9 };

interface Channel { name: string; unit: string; t: (k: number) => number; y: Float64Array; n: number }

/**
 * Join files that hold one channel each, as many Tektronix and Rigol scopes save them, into one
 * CSV text. Everything downstream, including the exported script, then works on a single file.
 */
export function mergeChannels(files: { name: string; table: Table }[]): { name: string; text: string; note: string | null } {
  const channels = files.map(({ name, table }): Channel => {
    const signals = table.columns.filter((_, k) => k !== table.timeColumn);
    if (signals.length !== 1) throw new Error(`${name} holds ${signals.length} channels. Only files with one channel each can be joined. To compare complete records, use Compare runs.`);
    const base = name.replace(/\.(csv|tsv|txt|dat)$/i, '').replace(/[",;()[\]\t]/g, ' ').trim();
    const time = table.timeColumn === null ? null : table.columns[table.timeColumn];
    if (!time && !table.dt) throw new Error(`${name} has no time axis, so it cannot be aligned with the other channel.`);
    const scale = TIME_SCALE[time?.unit || 's'];
    return { name: base, unit: signals[0].unit || 'V', y: signals[0].data, n: table.rows, t: time ? (k) => time.data[k] * scale : (k) => table.t0 + k * table.dt! };
  }).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  const [ref, ...rest] = channels, dt = (ref.t(ref.n - 1) - ref.t(0)) / (ref.n - 1);
  const same = rest.every((c) => c.n === ref.n && Math.abs(c.t(0) - ref.t(0)) < 0.01 * dt && Math.abs(c.t(c.n - 1) - ref.t(ref.n - 1)) < 0.01 * dt);
  const from = Math.max(...channels.map((c) => c.t(0))), to = Math.min(...channels.map((c) => c.t(c.n - 1)));
  if (!same && !(to - from > 0.5 * (ref.t(ref.n - 1) - ref.t(0)))) throw new Error('The files do not cover the same time span, so they are not channels of one record.');
  const rows = [['Time (s)', ...channels.map((c) => `${c.name} (${c.unit})`)].join(',')], at = rest.map(() => 0);
  for (let k = 0; k < ref.n; k++) {
    const t = ref.t(k);
    if (!same && (t < from || t > to)) continue;
    const others = rest.map((c, j) => {
      if (same) return c.y[k];
      while (at[j] < c.n - 2 && c.t(at[j] + 1) < t) at[j]++;
      const i = at[j], w = (t - c.t(i)) / (c.t(i + 1) - c.t(i));
      return c.y[i] + w * (c.y[i + 1] - c.y[i]);
    });
    rows.push([t, ref.y[k], ...others].join(','));
  }
  return {
    name: `${channels.map((c) => c.name).join(' + ')}.csv`, text: rows.join('\n'),
    note: same ? null : `The files have different time stamps, so ${rest.map((c) => c.name).join(', ')} was interpolated onto those of ${ref.name}.`,
  };
}
