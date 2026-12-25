import { useEffect, useState } from 'react';
import { ArrowSquareOut, Bell, BellSlash, BookOpenText } from '@phosphor-icons/react';
import { api } from '../api.js';
import { useApp } from '../App.jsx';
import { stale, useData } from '../lib/data.js';
import { Shelf } from './Row.jsx';
import Sheet from './Sheet.jsx';

// One place to read it, with what it costs
const Link = ({ l }) => (
  <li><a href={l.url} target="_blank" rel="noreferrer"><span className="where-site"><b>{l.site}</b>{l.price && <i className={`cost ${l.cost}`}>{l.price}</i>}</span><small>{l.kind}</small><ArrowSquareOut size={16} /></a></li>
);

// Where a manga or manhwa can be read officially, from AniList, and a switch to watch it:
// Radiant then tells you when an official English release or a download turns up.
export default function WhereSheet({ what, onClose }) {
  const { say } = useApp(), [w, setW] = useState(null), [err, setErr] = useState(null), [on, setOn] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    const q = new URLSearchParams(what.id ? { id: what.id } : { title: what.title });
    Promise.all([api(`/where?${q}`), api('/watching').catch(() => [])])
      .then(([x, list]) => { if (!live) return; setW(x); setOn(list.some((y) => y.id === x.id)); })
      .catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = async () => {
    setBusy(true);
    try {
      if (on) await api(`/watching/${w.id}`, { method: 'DELETE' }); else await api('/watching', { method: 'POST', body: { id: w.id } });
      setOn(!on); stale('/watching');
      say('ok', on ? `Stopped watching ${w.title}.` : `Watching ${w.title}. You'll get an alert for an English release or a download.`);
    } catch (e) { say('err', e.message); }
    setBusy(false);
  };
  const groups = w ? [...w.links.reduce((m, l) => m.set(l.language, [...(m.get(l.language) || []), l]), new Map())] : [];
  return (
    <Sheet title={w?.title || what.title} onClose={onClose} wide className="where-sheet">
      {err ? <div className="note">{err}</div> : !w ? <p className="soft">Looking it up on AniList</p> : (
        <>
          <div className="album-top">
            <span className="album-art book-art">{w.cover ? <img src={w.cover} alt="" /> : <BookOpenText size="40%" />}</span>
            <div>
              {w.original && w.original !== w.title && <p className="soft">{w.original}</p>}
              <p className="where-tags">
                <span className={`chip quiet ${w.english ? 'good' : ''}`}>{w.english ? 'Official in English' : 'No English release yet'}</span>
                {w.free && <span className="chip quiet good">Free to read in English</span>}
                {w.status && <span className="chip quiet">{w.status}</span>}
                {w.chapters && <span className="chip quiet">{w.chapters} chapters</span>}
              </p>
              <div className="actions">
                <button className={`btn ${on ? 'tile' : 'lit'}`} onClick={toggle} disabled={busy} data-autofocus>{on ? <><BellSlash size={18} />Stop watching</> : <><Bell size={18} weight="fill" />Watch</>}</button>
                <a className="btn tile" href={w.anilist} target="_blank" rel="noreferrer"><ArrowSquareOut size={18} />AniList</a>
              </div>
              <p className="soft where-note">{on ? 'Radiant checks twice a day and alerts you when it comes out officially in English, finishes, or turns up on your indexers.' : 'Watch it to get an alert when it comes out officially in English, finishes, or turns up on your indexers.'}</p>
            </div>
          </div>
          {groups.length ? groups.map(([lang, ls]) => (
            <section key={lang} className="where-group">
              <h3>{lang}</h3>
              <ul>{ls.map((l) => <Link key={l.url} l={l} />)}</ul>
            </section>
          )) : <p className="note">AniList doesn&rsquo;t list an official place to read it yet. Watch it to hear when that changes.</p>}
          {w.searches?.length > 0 && (
            <section className="where-group">
              <h3>Free and official: search for it</h3>
              <ul>{w.searches.map((l) => <Link key={l.url} l={l} />)}</ul>
              <p className="soft where-note">Libby and hoopla need a free card from your public library.</p>
            </section>
          )}
        </>
      )}
    </Sheet>
  );
}

// The series you watch, at the top of the Books page
export function Watching() {
  const { data } = useData('/watching', { maxAge: 60000 }), [open, setOpen] = useState(null);
  if (!data?.length) return null;
  return (
    <>
      <div className="gshelves discover">
        <Shelf title={<>Watching<small className="soft gshelf-note">Alerts for English releases and downloads</small></>}>
          {data.map((x) => (
            <article key={x.id} className="card tall gcard">
              <button className="card-hit" onClick={() => setOpen({ id: x.id, title: x.title })} aria-label={`${x.title}: where to read`}>
                <span className="art">{x.cover ? <img src={x.cover} alt="" loading="lazy" draggable="false" /> : <span className="noart">{x.title}</span>}</span>
              </button>
              <div className="cap"><b title={x.title}>{x.title}</b><small>{x.english ? 'Official in English' : 'Waiting for English'}{x.found?.length ? ' · found on indexers' : ''}</small></div>
            </article>
          ))}
        </Shelf>
      </div>
      {open && <WhereSheet what={open} onClose={() => setOpen(null)} />}
    </>
  );
}
