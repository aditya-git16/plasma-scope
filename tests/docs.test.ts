// The guide must match its source. Run `npm run docs` if one of these fails.
import { existsSync, readFileSync } from 'node:fs';
import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { chapters, figures, slug } from '../docs/content';
import layout from '../docs/images/layout.json';
import { markdown } from '../docs/markdown';

const at = (path: string) => new URL(`../docs/${path}`, import.meta.url), md = markdown(layout as never);

describe('guide', () => {
  it('has an up-to-date docs/README.md', () => expect(readFileSync(at('README.md'), 'utf8')).toBe(md));
  it('has a picture and a place on it for every explained part', () => {
    for (const f of figures) {
      const boxes = (layout as unknown as Record<string, { spots: number[][] }>)[f.id].spots;
      expect(boxes).toHaveLength(f.spots.length);
      for (const [, , w, h] of boxes) expect(w * h).toBeGreaterThan(0);
      for (const kind of ['', '-numbered']) expect(existsSync(at(`images/${f.id}${kind}.webp`))).toBe(true);
    }
  });
  it('has tables with the same number of cells in every row', () => {
    let cells = 0;
    for (const line of md.split('\n')) {
      const n = line.startsWith('|') ? line.replace(/\\\|/g, '').split('|').length : 0;
      if (n && cells) expect(n).toBe(cells);
      cells = n;
    }
  });
  it('links only to chapters that exist', () => {
    const ids = chapters.map((c) => slug(c.title));
    for (const [, id] of md.matchAll(/\]\(#([^)]+)\)/g)) expect(ids).toContain(id);
  });
  it('holds valid LaTeX', () => {
    const found = [...md.matchAll(/\$`([^`]+)`\$/g)];
    expect(found.length).toBeGreaterThan(50);
    for (const [, tex] of found) expect(() => katex.renderToString(tex.replace(/\\\|/g, '|'))).not.toThrow();
  });
});
