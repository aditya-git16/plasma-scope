import { renderSvg, type PlotSpec } from './svg';

export function download(data: Blob | string, filename: string, type = 'text/plain'): void {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type: `${type};charset=utf-8` }) : data);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface Figure {
  id: string;
  title: string;
  /** Built on demand, so the export shows the current zoom and settings. */
  specs: () => PlotSpec[];
  width: number;
  height: number;
}

export const figureSvg = (f: Figure) => renderSvg(f.specs(), f.width, f.height);

/** Rasterise to at least 2800 px across (400 dpi at 178 mm width), whatever the size on screen. */
export async function figurePng(f: Figure, scale = Math.max(4, 2800 / f.width)): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([figureSvg(f)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(f.width * scale);
    canvas.height = Math.round(f.height * scale);
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#FFFFFF';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('PNG encoding failed'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}
