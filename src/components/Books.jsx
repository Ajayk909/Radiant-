import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { BookOpen, BookOpenText, DownloadSimple, MagnifyingGlass, Trash } from '@phosphor-icons/react';
import { fmtBytes } from '../api.js';
import { useApp } from '../App.jsx';
import { useData } from '../lib/data.js';
import { allReading, onReading } from '../lib/reading.js';
import { Shelf } from './Row.jsx';
import Sheet from './Sheet.jsx';
import { groupBy, More, useView, ViewSwitch } from './LibKit.jsx';

const Reader = lazy(() => import('./Reader.jsx'));
const WhereSheet = lazy(() => import('./WhereSheet.jsx'));
const COMIC = /manga|manhwa|light novel|comic/i;
const SORT = {
  added: ['Newest first', (a, b) => b.added - a.added], title: ['A to Z', (a, b) => a.title.localeCompare(b.title)],
  author: ['Author', (a, b) => (a.author || '~').localeCompare(b.author || '~') || a.title.localeCompare(b.title)],
};

// Where you are in each book, re-read when a reader saves
function useReading() {
  const [r, setR] = useState(allReading);
  useEffect(() => onReading(() => setR(allReading())), []);
  return r;
}

// A book's cover: its own, or one made from its title in a colour picked from the title
const HUES = [340, 18, 42, 150, 190, 222, 262, 300];
export function BookCover({ b }) {
  const [bad, setBad] = useState(false);
  if (b.cover && !bad) return <img src={b.cover} alt="" loading="lazy" draggable="false" onError={() => setBad(true)} />;
  const h = HUES[[...b.title].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length];
  return (
    <span className="made-cover" style={{ '--h': h }}>
      <b>{b.title}</b>{b.author && <small>{b.author}</small>}
    </span>
  );
}
const doomBook = (b) => ({ title: b.title, files: [b.file] });
function BookCard({ b, read, onOpen, onDelete }) {
  const pct = read?.pct;
  return (
    <article className={`card book ${b.readable ? '' : 'dim'}`}>
      <button className="card-hit" onClick={() => onOpen(b)} aria-label={`${b.title}${b.author ? ` by ${b.author}` : ''}`}>
        <span className="art"><BookCover b={b} /></span>
        {b.format !== 'EPUB' && <span className="fmt">{b.kind === 'comic' ? 'Comic' : b.format}</span>}
        {pct > 0 && <span className="thin"><i style={{ transform: `scaleX(${pct})` }} /></span>}
      </button>
      {onDelete && <button className="card-bin" onClick={() => onDelete(doomBook(b))} aria-label={`Delete ${b.title}`} title="Delete from this PC"><Trash size={16} /></button>}
      <div className="cap"><b>{b.title}</b><small>{pct > 0 && pct < 0.99 ? `${Math.round(pct * 100)}% read` : pct >= 0.99 ? 'Finished' : b.author || b.format}</small></div>
    </article>
  );
}

export default function Books({ guest }) {
  const { me, remove } = useApp(), onDelete = guest ? undefined : remove, { data, error } = useData('/books', { maxAge: 30000, every: 60000 }), reading = useReading();
  const [view, setView] = useView(), [group, setGroup] = useState(null), [sort, setSort] = useState('added'), [q, setQ] = useState('');
  const [open, setOpen] = useState(null), [reader, setReader] = useState(null), [where, setWhere] = useState(null);
  const shelfOf = (b) => [b.shelf || 'Other'];
  // 'Other' (books with no known subject) always comes last
  const shelves = useMemo(() => { const g = groupBy(data || [], shelfOf, 1).big; return [...g.filter(([k]) => k !== 'Other'), ...g.filter(([k]) => k === 'Other')]; }, [data]);

  if (error && !data) return <div className="note">{error}</div>;
  if (!data) return <div className="grid books"><div className="card bone book"><span className="art" /></div></div>;
  if (!data.length) return guest ? <div className="empty"><h3>No books here yet</h3><p>When the owner adds some, they appear here.</p></div>
    : <div className="empty"><h3>No books yet</h3><p>EPUB, PDF and comic (CBZ) files you download under Books show up here, ready to read.</p><a className="btn lit" href="#/s/books">Find a book</a></div>;

  const card = (b) => <BookCard key={b.file} b={b} read={reading[b.file]} onOpen={setOpen} onDelete={onDelete} />;
  const read = (b) => { setOpen(null); setReader(b); };
  const canSave = !guest || me?.downloads;
  const go = (g) => { setGroup(g); setView('grid'); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  let body;
  if (view === 'shelves') {
    const going = data.filter((b) => reading[b.file]?.pct > 0 && reading[b.file].pct < 0.99).sort((a, b) => reading[b.file].at - reading[a.file].at);
    const { big: authors } = groupBy(data, (b) => (b.author ? [b.author] : []), 2);
    const series = groupBy(data, (b) => (b.series ? [b.series] : []), 2).big;
    body = (
      <div className="lib-shelves">
        {going.length > 0 && <Shelf title="Continue reading">{going.map(card)}</Shelf>}
        <Shelf title={<More label="Recently added" n={data.length} onClick={() => go(null)} />}>{data.slice(0, 18).map(card)}</Shelf>
        {series.slice(0, 6).map(([s, xs]) => <Shelf key={`s${s}`} title={`${s} series`}>{xs.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true })).map(card)}</Shelf>)}
        {shelves.filter(([s]) => s !== 'Other' || shelves.length > 1).map(([s, xs]) => <Shelf key={s} title={<More label={s} n={xs.length} onClick={() => go(s)} />}>{xs.slice(0, 24).map(card)}</Shelf>)}
        {authors.slice(0, 8).map(([a, xs]) => <Shelf key={`a${a}`} title={`By ${a}`}>{xs.map(card)}</Shelf>)}
      </div>
    );
  } else {
    const word = q.trim().toLowerCase();
    const list = data.filter((b) => (!group || shelfOf(b).includes(group)) && `${b.title} ${b.author || ''} ${b.series || ''}`.toLowerCase().includes(word)).sort(SORT[sort][1]);
    body = (
      <>
        <div className="bar-row">
          <label className="pick">Sort<select value={sort} onChange={(e) => setSort(e.target.value)}>{Object.entries(SORT).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="search"><MagnifyingGlass size={17} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by title, author or series" aria-label="Filter books" /></label>
        </div>
        {shelves.length > 1 && (
          <div className="chips genre-chips" role="group" aria-label="Shelf">
            <button className={`chip ${!group ? 'on' : ''}`} aria-pressed={!group} onClick={() => setGroup(null)}>All</button>
            {shelves.map(([s]) => <button key={s} className={`chip ${group === s ? 'on' : ''}`} aria-pressed={group === s} onClick={() => setGroup(group === s ? null : s)}>{s}</button>)}
          </div>
        )}
        {list.length ? <div className="grid books">{list.map(card)}</div> : <div className="empty"><h3>Nothing matches</h3><p>Try another shelf or a shorter word.</p></div>}
      </>
    );
  }

  const r = open && reading[open.file];
  return (
    <>
      <div className="bar-row"><ViewSwitch view={view} setView={setView} /><span className="soft">{data.length} book{data.length > 1 ? 's' : ''} · {fmtBytes(data.reduce((a, b) => a + b.size, 0))}</span>{!guest && <a className="btn tile small kavita-link" href={`${location.protocol}//${location.hostname}:5000/`} target="_blank" rel="noreferrer" title="Kavita: a full reader for manga, manhwa and comics, with its own reading progress"><BookOpenText size={16} />Open in Kavita</a>}</div>
      {body}
      {open && (
        <Sheet title={open.title} onClose={() => setOpen(null)} wide className="book-sheet">
          <div className="album-top">
            <span className="album-art book-art"><BookCover b={open} /></span>
            <div>
              <p className="soft">{[open.author, open.year, open.kind === 'comic' ? (open.pages ? `${open.pages} pages` : 'Comic') : open.format, fmtBytes(open.size)].filter(Boolean).join(' · ')}</p>
              {open.series && <p className="soft">Series: {open.series}</p>}
              <div className="actions">
                {open.readable ? <button className="btn lit" data-autofocus onClick={() => read(open)}>{r?.pct > 0 && r.pct < 0.99 ? <><BookOpenText size={18} weight="fill" />Continue · {Math.round(r.pct * 100)}%</> : <><BookOpen size={18} weight="fill" />Read</>}</button>
                  : <p className="note">{open.format} books can&rsquo;t be read in a browser. Save it and open it in a reading app, or get the EPUB.</p>}
                {canSave && <a className="btn tile" href={`/api/books/file?dl=1&file=${encodeURIComponent(open.file)}`} download><DownloadSimple size={18} />Save to this device</a>}
                {!guest && (COMIC.test(open.shelf || '') || open.kind === 'comic') && <button className="btn tile" onClick={() => { setOpen(null); setWhere({ title: open.series || open.title.replace(/,?\s*(vol(ume)?\.?|v)\s*\d+.*$/i, '') }); }}><BookOpenText size={18} />Where to read</button>}
                {onDelete && <button className="btn tile danger-soft" onClick={() => { setOpen(null); onDelete(doomBook(open)); }}><Trash size={18} />Delete</button>}
              </div>
            </div>
          </div>
          {open.about && <p className="book-about">{open.about}</p>}
          {open.subjects?.length > 0 && <div className="chips">{open.subjects.slice(0, 8).map((s) => <span key={s} className="chip quiet">{s}</span>)}</div>}
        </Sheet>
      )}
      {where && <Suspense fallback={null}><WhereSheet what={where} onClose={() => setWhere(null)} /></Suspense>}
      {reader && <Suspense fallback={<div className="reader"><div className="cin-spin" /></div>}><Reader book={reader} onClose={() => setReader(null)} /></Suspense>}
    </>
  );
}
