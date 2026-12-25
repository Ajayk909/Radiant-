import { useEffect, useState } from 'react';
import { Check, ClockCounterClockwise, HandWaving, MagnifyingGlass, Play, X } from '@phosphor-icons/react';
import { api, tmdb } from '../api.js';
import { useApp } from '../App.jsx';
import { load, stale, useData } from '../lib/data.js';
import { useDebounced } from './Stream.jsx';
import { Shelf } from './Row.jsx';
import Sheet from './Sheet.jsx';

// Each person's own Radiant: continue watching, history, and asking the owner for a title.
const pic = (p, size = 'w342') => (!p ? null : /^https?:/.test(p) ? tmdb(p, size) : p);
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 60 ? `${Math.max(1, m)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const left = (x) => { const s = Math.max(0, x.dur - x.at); return s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min left` : `${Math.max(1, Math.round(s / 60))} min left`; };

function Resume({ x, onForget }) {
  const { launch } = useApp(), pct = x.dur ? Math.min(1, x.at / x.dur) : 0, [bad, setBad] = useState(false);
  return (
    <article className="card wide resume">
      <button className="card-hit" onClick={() => launch('radiant', { file: x.file, label: x.label }, { id: x.id, type: x.type, title: x.title, poster: x.poster })} aria-label={`Continue ${x.title}${x.label ? `, ${x.label}` : ''}`}>
        <span className="art">{pic(x.poster, 'w500') && !bad ? <img src={pic(x.poster, 'w500')} alt="" loading="lazy" draggable="false" onError={() => setBad(true)} /> : <span className="noart">{x.title}</span>}<span className="resume-play"><Play size={22} weight="fill" /></span></span>
        <span className="thin"><i style={{ transform: `scaleX(${pct})` }} /></span>
      </button>
      {onForget && <button className="card-bin" onClick={() => onForget(x)} aria-label={`Remove ${x.title} from Continue watching`} title="Remove from Continue watching"><X size={15} weight="bold" /></button>}
      <div className="cap"><b title={x.title}>{x.title}</b><small>{[x.label, left(x)].filter(Boolean).join(' · ')}</small></div>
    </article>
  );
}

// Continue watching, for whoever is signed in (it follows them to any device)
export function ContinueShelf({ title = 'Continue watching' }) {
  const { data } = useData('/profile', { maxAge: 15000 }), [hist, setHist] = useState(false);
  const forget = async (x) => { await api('/profile/forget', { method: 'POST', body: { file: x.file } }).catch(() => {}); load('/profile').catch(() => {}); };
  if (!data) return null;
  return (
    <>
      {data.continue.length > 0 && <Shelf title={<>{title}{data.history.length > 0 && <button className="btn quiet small shelf-more" onClick={() => setHist(true)}><ClockCounterClockwise size={15} />History</button>}</>}>{data.continue.map((x) => <Resume key={x.file} x={x} onForget={forget} />)}</Shelf>}
      {!data.continue.length && data.history.length > 0 && <p className="soft hist-link"><button className="btn quiet small" onClick={() => setHist(true)}><ClockCounterClockwise size={15} />Your history ({data.history.length})</button></p>}
      {hist && <History items={data.history} onClose={() => setHist(false)} />}
    </>
  );
}

function History({ items, onClose }) {
  const { launch } = useApp();
  return (
    <Sheet title="Your history" onClose={onClose} wide className="hist-sheet">
      <ul className="hist">{items.map((x) => (
        <li key={x.file + x.updated}>
          <span className="hist-art">{pic(x.poster, 'w185') ? <img src={pic(x.poster, 'w185')} alt="" loading="lazy" /> : null}</span>
          <div><b>{x.title}</b><small>{[x.label, x.done ? 'Finished' : left(x), ago(x.updated)].filter(Boolean).join(' · ')}</small></div>
          <button className="btn tile small" onClick={() => { onClose(); launch('radiant', { file: x.file, label: x.label }, { id: x.id, type: x.type, title: x.title, poster: x.poster }); }}><Play size={15} weight="fill" />{x.done ? 'Watch again' : 'Continue'}</button>
        </li>
      ))}</ul>
    </Sheet>
  );
}

const STATUS = { waiting: ['Waiting for an answer', ''], approved: ['Approved: on its way', 'good'], declined: ['Not this time', 'bad'] };
// A friend asks for a movie or show; the owner gets an alert with Approve and Decline
export function AskSheet({ onClose }) {
  const { say } = useApp(), [q, setQ] = useState(''), dq = useDebounced(q.trim(), 350), [res, setRes] = useState(null), [sent, setSent] = useState({});
  useEffect(() => {
    let live = true;
    if (dq.length < 2) { setRes(null); return undefined; }
    api(`/asks/search?q=${encodeURIComponent(dq)}`).then((r) => live && setRes(r)).catch((e) => live && setRes({ error: e.message }));
    return () => { live = false; };
  }, [dq]);
  const ask = async (x) => {
    setSent((s) => ({ ...s, [x.type + x.id]: 'busy' }));
    try { await api('/asks', { method: 'POST', body: { type: x.type, id: x.id, title: x.title, year: x.year, poster: x.poster } }); setSent((s) => ({ ...s, [x.type + x.id]: 'done' })); stale('/profile', '/asks'); say('ok', `Asked for ${x.title}. You'll see the answer under Your requests.`); }
    catch (e) { setSent((s) => ({ ...s, [x.type + x.id]: null })); say('err', e.message); }
  };
  return (
    <Sheet title="Ask for a movie or show" onClose={onClose} wide className="ask-sheet">
      <label className="search"><MagnifyingGlass size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title of a movie or show" aria-label="Title" data-autofocus /></label>
      {!res ? <p className="soft">Type a title. The owner gets your request and decides.</p>
        : res.error ? <div className="note">{res.error}</div>
        : !res.length ? <p className="soft">Nothing found for &ldquo;{dq}&rdquo;.</p>
        : <ul className="ask-list">{res.map((x) => {
          const st = sent[x.type + x.id], have = x.status === 5;
          return (
            <li key={x.type + x.id}>
              <span className="hist-art">{x.poster ? <img src={tmdb(x.poster, 'w185')} alt="" loading="lazy" /> : null}</span>
              <div><b>{x.title}</b><small>{[x.type === 'tv' ? 'Show' : 'Movie', x.year].filter(Boolean).join(' · ')}</small></div>
              {have ? <span className="chip quiet good">Already here</span>
                : <button className={`btn small ${st === 'done' ? 'tile' : 'lit'}`} disabled={!!st} onClick={() => ask(x)}>{st === 'done' ? <><Check size={15} weight="bold" />Asked</> : <><HandWaving size={15} />Ask</>}</button>}
            </li>
          );
        })}</ul>}
    </Sheet>
  );
}

// A friend's own requests and their answers
export function MyAsks() {
  const { data } = useData('/profile', { maxAge: 15000 }), { say } = useApp();
  if (!data?.asks?.length) return null;
  const cancel = async (a) => { try { await api(`/asks/${a.id}`, { method: 'DELETE' }); load('/profile').catch(() => {}); } catch (e) { say('err', e.message); } };
  return (
    <section className="block my-asks">
      <h2>Your requests</h2>
      <ul className="ask-list">{data.asks.slice(0, 12).map((a) => (
        <li key={a.id}>
          <span className="hist-art">{a.poster ? <img src={tmdb(a.poster, 'w185')} alt="" loading="lazy" /> : null}</span>
          <div><b>{a.title}</b><small>{[a.type === 'tv' ? 'Show' : 'Movie', a.year, ago(a.at)].filter(Boolean).join(' · ')}</small></div>
          <span className={`chip quiet ${STATUS[a.status][1]}`}>{STATUS[a.status][0]}</span>
          {a.status === 'waiting' && <button className="btn quiet small" onClick={() => cancel(a)}>Cancel</button>}
        </li>
      ))}</ul>
    </section>
  );
}

// The owner's side: open requests with Approve / Decline, and each friend's watching
export function OwnerAsks() {
  const { say } = useApp(), { data } = useData('/asks', { every: 30000, maxAge: 5000 }), [busy, setBusy] = useState({});
  const waiting = (data || []).filter((a) => a.status === 'waiting'), done = (data || []).filter((a) => a.status !== 'waiting').slice(0, 6);
  const answer = async (a, ok) => {
    setBusy((b) => ({ ...b, [a.id]: true }));
    try { await api(`/asks/${a.id}/decide`, { method: 'POST', body: { ok } }); say('ok', ok ? `${a.title} is requested in Seerr.` : `Declined ${a.title}.`); load('/asks').catch(() => {}); }
    catch (e) { say('err', e.message); }
    setBusy((b) => ({ ...b, [a.id]: false }));
  };
  if (!data) return null;
  return (
    <section className="block owner-asks">
      <h2><HandWaving size={22} weight="duotone" />Requests</h2>
      {!waiting.length ? <p className="soft">No requests waiting. When a friend asks for something, you get an alert on your phone with Approve and Decline, and it shows up here.</p>
        : <ul className="ask-list">{waiting.map((a) => (
          <li key={a.id}>
            <span className="hist-art">{a.poster ? <img src={tmdb(a.poster, 'w185')} alt="" loading="lazy" /> : null}</span>
            <div><b>{a.title}</b><small>{[a.type === 'tv' ? 'Show' : 'Movie', a.year, `asked by ${a.who.map((w) => w.name).join(', ')}`, ago(a.at)].filter(Boolean).join(' · ')}</small></div>
            <button className="btn small lit" disabled={busy[a.id]} onClick={() => answer(a, true)}><Check size={15} weight="bold" />Approve</button>
            <button className="btn small tile" disabled={busy[a.id]} onClick={() => answer(a, false)}><X size={15} weight="bold" />Decline</button>
          </li>
        ))}</ul>}
      {done.length > 0 && <p className="soft ask-done">Lately: {done.map((a) => `${a.title} (${a.status})`).join(', ')}</p>}
    </section>
  );
}

export function Friends() {
  const { data } = useData('/friends', { every: 60000, maxAge: 10000 });
  if (!data?.length) return null;
  return (
    <section className="block friends">
      <h2>What your friends are watching</h2>
      <ul className="friend-list">{data.map((f) => (
        <li key={f.id} className="tile">
          <header><b>{f.name}</b><small className="soft">{f.last ? `Last watched ${ago(f.last)}` : 'Hasn’t watched anything yet'} · {f.watched || 0} finished{f.waiting ? ` · ${f.waiting} request${f.waiting > 1 ? 's' : ''} waiting` : ''}</small></header>
          {f.recent?.length > 0 && <ul className="friend-recent">{f.recent.slice(0, 6).map((x) => (
            <li key={x.file + x.updated} title={`${x.title}${x.label ? ` · ${x.label}` : ''}`}>
              <span className="hist-art">{pic(x.poster, 'w185') ? <img src={pic(x.poster, 'w185')} alt="" loading="lazy" /> : null}<span className="thin"><i style={{ transform: `scaleX(${x.done ? 1 : x.dur ? x.at / x.dur : 0})` }} /></span></span>
              <small>{x.title}</small>
            </li>
          ))}</ul>}
        </li>
      ))}</ul>
    </section>
  );
}
