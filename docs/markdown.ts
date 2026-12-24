import { chapters, slug, type Block, type Figure } from './content';

/** GitHub reads $`…`$ as LaTeX without treating backslashes and underscores inside it as Markdown. */
const text = (s: string) => s.replace(/\$([^$]+)\$/g, (_, m: string) => `$\`${m}\`$`);
const cell = (s: string) => text(s).replace(/\|/g, '\\|');
const table = (head: string[], rows: string[][]) => [head, head.map(() => '---'), ...rows].map((r, k) => `| ${r.map(k === 1 ? String : cell).join(' | ')} |`).join('\n');

type Layout = Record<string, { width: number }>;

function figure(f: Figure, width: number): string {
  return [
    `**${f.title}**`,
    `<img src="images/${f.id}-numbered.webp" alt="${f.alt}. Numbers match the table below."${width < 600 ? ` width="${width}"` : ' width="100%"'}>`,
    table(['', 'Item', 'What it is and does'], f.spots.map((s, k) => [String(k + 1), `**${s.name}**`, s.text])),
  ].join('\n\n');
}

function block(b: Block, layout: Layout): string {
  if (typeof b === 'string') return text(b);
  if ('heading' in b) return `### ${b.heading}`;
  if ('list' in b) return b.list.map((s) => `- ${text(s)}`).join('\n');
  if ('steps' in b) return b.steps.map((s, k) => `${k + 1}. ${text(s)}`).join('\n');
  if ('head' in b) return table(b.head, b.rows);
  return figure(b.figure, layout[b.figure.id]?.width ?? 0);
}

/** The whole guide as GitHub Markdown. */
export function markdown(layout: Layout): string {
  return [
    '<!-- Made from docs/content.ts by `npm run docs`. Edit that file, not this one. -->',
    '# PlasmaScope guide',
    'Every button, setting and number in PlasmaScope, and what to do with it.',
    '> **[Open the interactive guide](https://aditya-git16.github.io/plasma-scope/docs/)** to hover any part of a picture and see what it does, or to switch a picture to the live app. **[Open the app](https://aditya-git16.github.io/plasma-scope/)** to start measuring.',
    '![Dragging the timing skew changes the power of a nearly capacitive load](images/skew-demo.webp)',
    '## Contents',
    chapters.map((c, k) => `${k + 1}. [${c.title}](#${slug(c.title)})`).join('\n'),
    ...chapters.flatMap((c) => [`## ${c.title}`, ...c.body.map((b) => block(b, layout))]),
  ].join('\n\n') + '\n';
}
