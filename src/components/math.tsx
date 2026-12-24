import { memo } from 'react';
import katex from 'katex';

/** Inline mathematics. Memoised, so live number updates never re-typeset a symbol. */
export const M = memo(function M({ children, display = false }: { children: string; display?: boolean }) {
  return <span className={display ? 'equation' : 'math'} dangerouslySetInnerHTML={{ __html: katex.renderToString(children, { displayMode: display, throwOnError: false }) }} />;
});

/** Text with mathematics between dollar signs. Punctuation after a formula stays on its line. */
export const Prose = memo(function Prose({ children }: { children: string }) {
  const parts = children.split('$');
  return parts.map((s, k) => {
    if (k % 2 === 0) return <span key={k}>{k ? s.replace(/^[.,;:)]+/, '') : s}</span>;
    return <span key={k} className="keep"><M>{s}</M>{/^[.,;:)]+/.exec(parts[k + 1] ?? '')?.[0]}</span>;
  });
});

export const Chevron = () => <svg className="icon" viewBox="0 0 14 14" aria-hidden="true"><path d="M3.5 5.5 7 9l3.5-3.5" /></svg>;
