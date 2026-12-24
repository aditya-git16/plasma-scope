import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Prose } from '../src/components/math';
import { chapters, slug, type Block, type Figure } from './content';
import layout from './images/layout.json';

const images = import.meta.glob<string>(['./images/*.webp', '!./images/*-numbered.webp', '!./images/skew-demo.webp'], { eager: true, query: '?url', import: 'default' });
type Box = [x: number, y: number, width: number, height: number];
const layouts = layout as unknown as Record<string, { width: number; height: number; spots: Box[] }>;
const pct = (x: number) => `${100 * x}%`;

/** Text with $LaTeX$, **bold**, `code` and links to chapters. */
function Text({ children }: { children: string }) {
  return children.split(/(\*\*.+?\*\*|`[^`]+`|\[[^\]]+\]\(#[^)]+\))/).map((s, k): ReactNode => {
    const link = /^\[(.+)\]\((#.+)\)$/.exec(s);
    if (link) return <a key={k} href={link[2]}>{link[1]}</a>;
    if (s.startsWith('**')) return <strong key={k}><Prose>{s.slice(2, -2)}</Prose></strong>;
    if (s.startsWith('`')) return <code key={k}>{s.slice(1, -1)}</code>;
    return <Prose key={k}>{s}</Prose>;
  });
}

/** The running app in the state of the picture, scaled to the width of the page. */
function Live({ hash, title }: { hash: string; title: string }) {
  const box = useRef<HTMLDivElement>(null), [scale, setScale] = useState(0);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setScale(e.contentRect.width / 1440));
    o.observe(box.current!);
    return () => o.disconnect();
  }, []);
  return <div className="live" ref={box} style={{ height: 900 * scale }}>{scale > 0 && <iframe title={`${title}, live`} src={`../#${hash}`} style={{ transform: `scale(${scale})` }} />}</div>;
}

function Picture({ figure: f }: { figure: Figure }) {
  const { width, height, spots } = layouts[f.id], root = useRef<HTMLElement>(null);
  const [active, setActive] = useState<number | null>(null), [live, setLive] = useState(false), [listed, setListed] = useState(false), [shift, setShift] = useState(0);
  const wide = width > 600, b = active === null ? null : spots[active];
  // Small boxes lie above the panels that contain them.
  const order = useMemo(() => spots.map((_, k) => k).sort((p, q) => spots[q][2] * spots[q][3] - spots[p][2] * spots[p][3]), [spots]);
  const card = b && (() => {
    const below = b[1] + b[3] < 0.62 || b[3] > 0.6, tall = b[3] > 0.6, style: Record<string, string> = {};
    if (tall) style.top = pct(b[1] + 0.06); else if (below) style.top = `calc(${pct(b[1] + b[3])} + 8px)`; else style.bottom = `calc(${pct(1 - b[1])} + 8px)`;
    if (b[0] + b[2] / 2 > 0.55) style.right = pct(Math.max(0.01, 1 - b[0] - b[2])); else style.left = pct(Math.max(0.01, b[0]));
    return style;
  })();
  /** From the list beside a tall picture: slide the picture so that the part is in view. */
  const point = (k: number) => {
    setActive(k); setListed(true);
    const tall = root.current!.querySelector('.shot')!.clientHeight, room = innerHeight - 90, [, y, , h] = spots[k];
    setShift(Math.max(0, Math.min(tall - room, (y + h / 2) * tall - room / 2)));
  };
  const hover = (k: number) => { setActive(k); setListed(false); };
  const pick = (k: number) => {
    setLive(false); hover(k);
    if (!wide) point(k);
    const r = root.current!.getBoundingClientRect();
    if (r.top < 0 || r.top > innerHeight * 0.6) root.current!.scrollIntoView({ block: 'start', behavior: 'instant' });
  };
  return (
    <figure ref={root} className={wide ? 'wide' : 'narrow'} id={`figure-${f.id}`}>
      <figcaption>
        <span className="name">{f.title}</span>
        {f.open && (
          <span className="switch" role="group" aria-label="Picture or live app">
            <button type="button" aria-pressed={!live} onClick={() => setLive(false)}>Explain</button>
            <button type="button" aria-pressed={live} onClick={() => { setLive(true); setActive(null); }}>Try it live</button>
          </span>
        )}
      </figcaption>
      <div className="pane">
        {live ? <Live hash={f.open!} title={f.title} /> : (
          <div className="shot" style={wide ? undefined : { top: 70 - shift }} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setActive(null); }} onKeyDown={(e) => { if (e.key === 'Escape') setActive(null); }}>
            <img src={images[`./images/${f.id}.webp`]} width={width} height={height} alt={f.alt} loading="lazy" />
            {order.map((k) => {
              const [x, y, w, h] = spots[k];
              return (
                <button
                  key={k} type="button" className={`spot ${k === active ? 'active' : ''}`} style={{ left: pct(x), top: pct(y), width: pct(w), height: pct(h) }}
                  aria-label={f.spots[k].name.replace(/[$\\]/g, '')} aria-describedby={k === active ? `card-${f.id}` : undefined}
                  onPointerEnter={(e) => { if (e.pointerType === 'mouse') hover(k); }} onFocus={() => hover(k)} onClick={() => hover(k)}
                />
              );
            })}
            {b && !(listed && !wide) && <div className="card" id={`card-${f.id}`} style={wide ? card! : { top: pct(b[1]) }}><b><Prose>{f.spots[active!].name}</Prose></b><p><Text>{f.spots[active!].text}</Text></p></div>}
          </div>
        )}
        <ol className="items">
          {f.spots.map((s, k) => (
            <li key={s.name} className={k === active ? 'active' : ''} onPointerEnter={(e) => { if (!wide && e.pointerType === 'mouse') point(k); }}>
              <button type="button" onClick={() => pick(k)} title="Show in the picture"><Prose>{s.name}</Prose></button>
              <p><Text>{s.text}</Text></p>
            </li>
          ))}
        </ol>
      </div>
    </figure>
  );
}

function Content({ block: b }: { block: Block }) {
  if (typeof b === 'string') return <p><Text>{b}</Text></p>;
  if ('heading' in b) return <h3>{b.heading}</h3>;
  if ('list' in b) return <ul>{b.list.map((s) => <li key={s}><Text>{s}</Text></li>)}</ul>;
  if ('steps' in b) return <ol className="steps">{b.steps.map((s) => <li key={s}><Text>{s}</Text></li>)}</ol>;
  if ('figure' in b) return <Picture figure={b.figure} />;
  return (
    <div className="scroll">
      <table>
        <thead><tr>{b.head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{b.rows.map((r) => <tr key={r[0]}>{r.map((c, k) => <td key={k}><Text>{c}</Text></td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

const words = (s: string) => s.toLowerCase().replace(/\\mathrm|[$\\{}_*`]/g, '');
const index = chapters.flatMap((c) => c.body.flatMap((b) => (typeof b === 'object' && 'figure' in b ? b.figure.spots.map((s) => ({ ...s, figure: b.figure.id, chapter: c.title, key: words(`${s.name} ${s.text}`) })) : [])));

/** Find a control by name or by what it does. */
function Search() {
  const [q, setQ] = useState(''), terms = words(q).split(/\s+/).filter(Boolean);
  const hits = terms.length ? index.filter((s) => terms.every((t) => s.key.includes(t))).sort((a, b) => +words(b.name).includes(terms[0]) - +words(a.name).includes(terms[0])).slice(0, 8) : [];
  return (
    <div className="search">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a button or number" aria-label="Find a button or number" onKeyDown={(e) => { if (e.key === 'Escape') setQ(''); }} />
      {terms.length > 0 && (
        <ul>
          {hits.map((s) => (
            <li key={`${s.figure}${s.name}`}><button type="button" onClick={() => {
              setQ('');
              const list = document.querySelectorAll<HTMLButtonElement>(`#figure-${s.figure} .items button`);
              list[index.filter((o) => o.figure === s.figure).findIndex((o) => o.name === s.name)].click();
            }}><span><Prose>{s.name}</Prose></span><small>{s.chapter}</small></button></li>
          ))}
          {!hits.length && <li className="none">Nothing found</li>}
        </ul>
      )}
    </div>
  );
}

export function Guide() {
  const [here, setHere] = useState(slug(chapters[0].title));
  useEffect(() => {
    const track = () => {
      const passed = chapters.map((c) => slug(c.title)).filter((id) => document.getElementById(id)!.getBoundingClientRect().top < 160);
      setHere(passed.at(-1) ?? slug(chapters[0].title));
    };
    addEventListener('scroll', track, { passive: true });
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    return () => removeEventListener('scroll', track);
  }, []);
  return (
    <>
      <header>
        <a className="brand" href="../">PlasmaScope</a><span>Guide</span>
        <Search />
        <a className="app" href="../">Open the app</a>
      </header>
      <div className="page">
        <nav aria-label="Contents"><ol>{chapters.map((c) => <li key={c.title}><a href={`#${slug(c.title)}`} aria-current={slug(c.title) === here || undefined}>{c.title}</a></li>)}</ol></nav>
        <main>
          <div className="intro">
            <h1>PlasmaScope guide</h1>
            <p>Every button, setting and number, and what to do with it. Hover any part of a picture to see what it is. On a touch screen, tap it. <strong>Try it live</strong> replaces the picture with the running app.</p>
          </div>
          {chapters.map((c) => (
            <section key={c.title} id={slug(c.title)}>
              <h2>{c.title}</h2>
              {c.body.map((b, k) => <Fragment key={k}><Content block={b} /></Fragment>)}
            </section>
          ))}
        </main>
      </div>
    </>
  );
}
