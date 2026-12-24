import { useEffect, useRef } from 'react';
import type { Figure } from '../export/download';

/** Charts on screen, listed by the Export menu. */
const registry = new Map<string, Figure>();
export const currentFigures = () => [...registry.values()];

export function useFigure(figure: Figure | null): void {
  const latest = useRef(figure);
  latest.current = figure;
  const id = figure?.id;
  useEffect(() => {
    if (!id) return;
    registry.set(id, {
      id,
      get title() { return latest.current!.title; },
      get width() { return latest.current!.width; },
      get height() { return latest.current!.height; },
      specs: () => latest.current!.specs(),
    });
    return () => void registry.delete(id);
  }, [id]);
}
