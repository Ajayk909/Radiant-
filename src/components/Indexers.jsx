import { useEffect, useMemo, useReducer, useState } from 'react';
import { ArrowSquareOut, CaretLeft, Check, CloudCheck, Hand, MagnifyingGlass, Robot, ShieldStar, Sparkle, WarningCircle, X } from '@phosphor-icons/react';
import { api } from '../api.js';
import { useApp } from '../App.jsx';
import { stale, useData } from '../lib/data.js';
import { VpnBanner } from './Releases.jsx';

const CATS = { movies: 'Movies', music: 'Music', anime: 'Anime', games: 'Games', books: 'Books', manga: 'Manga & manhwa' };
const STAGES = [['finding', 'Finding', 'Public sites in Prowlarr’s catalog'], ['adding', 'Adding', 'Into Prowlarr, sync paused'], ['testing', 'Testing', 'Does each one answer?'],
  ['benchmarking', 'Benchmarking', 'Real searches, timed'], ['choosing', 'Choosing', 'The best few per category']];
const ago = (t) => { if (!t) return 'never'; const m = (Date.now() - t) / 6e4; return m < 1 ? 'just now' : m < 60 ? `${Math.round(m)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440) === 1 ? '1 day' : `${Math.round(m / 1440)} days`} ago`; };
const secs = (ms) => (ms == null ? '–' : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
const best = (scores) => Math.max(0, ...Object.values(scores || {}).map((s) => (typeof s === 'number' ? s : s?.score) || 0));

// The finder's events folded into one picture: where it is, and what happened to each site.
function reduce(st, ev) {
  if (ev.reset) return { stage: null, note: '', items: {}, order: [], done: null, error: null, running: false, started: null };
  if (ev.type === 'hello') return { ...st, running: ev.running || st.running };
  if (ev.type === 'stage') return { ...st, stage: ev.stage, note: ev.note, running: true, started: st.started || ev.at, ...(ev.stage === 'finding' && !st.stage ? { items: {}, order: [], done: null, error: null } : {}) };
  if (ev.type === 'done') return { ...st, running: false, done: ev, stage: 'done' };
  if (ev.type === 'error') return { ...st, running: false, error: ev.note };
  if (ev.type !== 'item') return st;
  const had = st.items[ev.name], order = had ? st.order : [...st.order, ev.name];
  const x = { ...(had || { cats: [] }), cats: ev.cats || had?.cats || [], stage: ev.stage, status: ev.status, note: ev.note ?? had?.note, flare: ev.flare || had?.flare, scores: ev.scores || had?.scores, auto: ev.auto ?? had?.auto };
  return { ...st, running: true, items: { ...st.items, [ev.name]: x }, order };
}
const FRESH = { stage: null, note: '', items: {}, order: [], done: null, error: null, running: false, started: null };

export function useFinder() {
  const [st, put] = useReducer(reduce, FRESH);
  useEffect(() => {
    const es = new EventSource('/api/indexers/progress');
    es.onmessage = (m) => { try { const ev = JSON.parse(m.data); put(ev); if (ev.type === 'done' || ev.type === 'error') stale('/indexers'); } catch { /* ignore */ } };
    return () => es.close();
  }, []);
  return [st, () => put({ reset: true })];
}

function chipState(x) {
  if (x.stage === 'choosing') return x.status; // picked, removed
  if (x.status === 'fail') return 'fail';
  if (x.stage === 'benchmarking') return x.status === 'running' ? 'busy' : x.status; // ok, weak
  if (x.status === 'retry') return 'busy';
  return x.stage === 'finding' ? 'found' : 'ok';
}
const CHIP_NOTE = { found: 'Found', busy: 'Working', ok: 'Answered', weak: 'Too slow or empty', fail: 'Failed', picked: 'Kept', removed: 'Removed' };

export function Finder({ st }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!st.running) return undefined; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [st.running]);
  const at = st.done ? STAGES.length : Math.max(0, STAGES.findIndex(([k]) => k === st.stage));
  const xs = st.order.map((n) => [n, st.items[n]]), count = (f) => xs.filter(([, x]) => f(x)).length;
  const tally = [['Found', xs.length], ['Failed', count((x) => x.status === 'fail')], ['Scored', count((x) => x.scores)], ['Kept', count((x) => x.status === 'picked')]];
  const elapsed = st.started ? Math.round(((st.done?.at || now) - st.started) / 1000) : 0;
  return (
    <section className="ixf glass" aria-label="Indexer finder progress">
      <ol className="ix-rail">
        {STAGES.map(([k, l, d], i) => (
          <li key={k} className={i < at ? 'past' : i === at && st.running ? 'now' : ''} aria-current={i === at && st.running ? 'step' : undefined}>
            <span className="dot">{i < at ? <Check size={14} weight="bold" /> : i + 1}</span><b>{l}</b><small>{d}</small>
          </li>
        ))}
      </ol>
      <div className="ixf-line" role="status" aria-live="polite">
        {st.error ? <p className="warn"><WarningCircle size={18} weight="fill" />{st.error}</p>
          : <p>{st.done ? <><Sparkle size={18} weight="fill" />Done. {st.done.note}.</> : st.note || 'Starting'}</p>}
        <span className="num soft">{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}</span>
      </div>
      <dl className="tally">{tally.map(([l, n]) => <div key={l}><dt>{l}</dt><dd className="num">{n}</dd></div>)}</dl>
      <ul className="board">
        {xs.map(([n, x], i) => {
          const c = chipState(x), sc = x.scores && best(x.scores);
          return (
            <li key={n} className={`chip-ix ${c}`} style={{ '--i': Math.min(i, 40) }} title={[CHIP_NOTE[c], x.note].filter(Boolean).join(': ')}>
              <span className="chip-top"><b>{n}</b>{x.flare && <CloudCheck size={14} weight="fill" aria-label="Through FlareSolverr" />}{c === 'picked' && <Check size={14} weight="bold" />}{c === 'fail' && <X size={13} weight="bold" />}</span>
              <span className="chip-cats">{x.cats.map((k) => <i key={k} className={`cat-${k}`} title={CATS[k]} />)}<small>{c === 'fail' ? x.note || 'Failed' : sc != null && x.scores ? `${sc} / 100` : CHIP_NOTE[c]}</small></span>
              {x.scores && <span className="chip-bar"><i style={{ transform: `scaleX(${sc / 100})` }} /></span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Switch({ on, label, onChange, busy }) {
  return <button role="switch" aria-checked={on} aria-label={label} className={`mini-switch ${on ? 'on' : ''}`} disabled={busy} onClick={() => onChange(!on)}><i /></button>;
}

function Active({ list }) {
  const { say } = useApp(), [busy, setBusy] = useState({});
  const flip = async (x, on) => {
    setBusy((b) => ({ ...b, [x.id]: true }));
    try { await api(`/indexers/${x.id}`, { method: 'POST', body: { on } }); stale('/indexers'); say('ok', `${x.name} is ${on ? 'on' : 'off'}.`); }
    catch (e) { say('err', e.message); } finally { setBusy((b) => ({ ...b, [x.id]: false })); }
  };
  return (
    <div className="ix-table" role="table" aria-label="Active indexers">
      <div className="ix-row head" role="row"><span role="columnheader">Indexer</span><span role="columnheader">Categories and scores</span><span role="columnheader">Speed</span><span role="columnheader">Checked</span><span role="columnheader">Status</span><span role="columnheader" className="sr">On</span></div>
      {list.map((x) => (
        <div key={x.id} className={`ix-row ${x.enabled ? '' : 'off'}`} role="row">
          <span role="cell" className="ix-name">
            <b>{x.name}</b>
            <small className={`who ${x.auto ? 'auto' : 'hand'}`}>{x.auto ? <><Robot size={13} weight="fill" />Chosen by Radiant</> : <><Hand size={13} weight="fill" />Added by you</>}{x.flare && <span title="Goes through FlareSolverr"><CloudCheck size={13} weight="fill" /></span>}</small>
          </span>
          <span role="cell" className="ix-cats">{x.cats.map((k) => <span key={k} className={`score cat-${k}`}><i />{CATS[k]}{x.scores?.[k] != null && <b className="num">{x.scores[k]}</b>}</span>)}</span>
          <span role="cell" className="num">{secs(x.ms)}</span>
          <span role="cell" className="soft">{ago(x.lastChecked)}</span>
          <span role="cell" className={`state ${x.status}`} title={x.lastError || undefined}>{x.status === 'ok' ? 'Working' : x.status === 'off' ? 'Off' : `Failing${x.fails ? ` (${x.fails} night${x.fails > 1 ? 's' : ''})` : ''}`}</span>
          <span role="cell"><Switch on={x.enabled} busy={busy[x.id]} label={`${x.name} on`} onChange={(on) => flip(x, on)} /></span>
        </div>
      ))}
    </div>
  );
}

function NeedsAccount({ list }) {
  const [cat, setCat] = useState('all'), [all, setAll] = useState(false);
  const shown = list.filter((x) => cat === 'all' || x.cats.includes(cat)), cut = all ? shown : shown.slice(0, 9);
  return (
    <section className="block">
      <div className="block-head"><h2>Needs an account</h2>
        <div className="seg">{[['all', 'All'], ...Object.entries(CATS)].map(([k, l]) => <button key={k} className={cat === k ? 'on' : ''} aria-pressed={cat === k} onClick={() => setCat(k)}>{l}</button>)}</div>
      </div>
      <p className="soft lede">Radiant never adds these for you. Join on the site first, then add the indexer in Prowlarr with your own login. Free sites only need a sign-up; invite-only ones open now and then or ask for an interview.</p>
      <ul className="accounts">{cut.map((x) => (
        <li key={x.name} className="tile">
          <div><b>{x.name}</b><span className={`tag ${x.privacy === 'semiPrivate' ? 'free' : 'invite'}`}>{x.privacy === 'semiPrivate' ? 'Free account' : 'Invite only'}</span></div>
          <small className="soft">{x.cats.map((k) => CATS[k]).join(', ')}</small>
          {x.about && <p>{x.about}</p>}
          {x.url && <a className="btn quiet small" href={x.url} target="_blank" rel="noreferrer noopener"><ArrowSquareOut size={15} />Visit site</a>}
        </li>))}
      </ul>
      {shown.length > cut.length && <button className="btn tile small" onClick={() => setAll(true)}>Show all {shown.length}</button>}
    </section>
  );
}

export default function Indexers() {
  const { say } = useApp(), { data, error } = useData('/indexers', { maxAge: 10000 }), [st, reset] = useFinder();
  const [starting, setStarting] = useState(false), [asked, setAsked] = useState(false), running = st.running || data?.running;
  const find = async () => {
    setStarting(true); setAsked(true); reset();
    try { await api('/indexers/find', { method: 'POST' }); } catch (e) { say('err', e.message); } finally { setStarting(false); }
  };
  const picks = useMemo(() => Object.fromEntries(Object.keys(CATS).map((k) => [k, (data?.active || []).filter((x) => x.enabled && x.cats.includes(k)).length])), [data]);
  const last = data?.lastRun;
  return (
    <div className="page indexers">
      <header className="svc-head">
        <a className="btn quiet small" href="#/settings/downloads"><CaretLeft size={14} weight="bold" />Settings</a>
        <div className="page-head">
          <h1>Indexers</h1>
          <button className="btn lit" onClick={find} disabled={running || starting}><MagnifyingGlass size={19} weight="bold" />{running ? 'Finding the best indexers' : 'Find the best indexers for me'}</button>
        </div>
        <p className="lede">The sites Radiant and your apps search. The finder tries every public site in Prowlarr&rsquo;s catalog, times real searches, and keeps the best four or so for each of Movies, Music, Anime, Games, Books and Manga &amp; manhwa, plus a strong specialist where there is one. It never touches the ones you added yourself.</p>
      </header>
      <VpnBanner />
      <dl className="cat-sum">{Object.entries(CATS).map(([k, l]) => <div key={k} className={`cat-${k}`}><dt><i />{l}</dt><dd className="num">{picks[k] ?? '–'}</dd><small>{picks[k] === 1 ? 'indexer' : 'indexers'}</small></div>)}</dl>
      {(running || (asked && st.order.length > 0)) && <Finder st={st} />}
      {error && !data && <div className="note err">{error}</div>}
      <section className="block">
        <div className="block-head"><h2>Active</h2><span className="soft">{last?.at ? `Last finder run ${ago(last.at)}${last.seconds ? `, took ${Math.max(1, Math.round(last.seconds / 60))} min` : ''}.` : 'The finder hasn’t run yet.'} Checked again every night; three failed nights turn one off and the next best takes its place.</span></div>
        {!data ? <div className="ix-table">{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <div key={i} className="ix-row bone" />)}</div>
          : data.active.length ? <Active list={data.active} />
          : <div className="empty"><h3>No indexers yet</h3><p>Run the finder above. It takes a few minutes.</p></div>}
      </section>
      {data?.needsAccount?.length > 0 && <NeedsAccount list={data.needsAccount} />}
      <p className="soft fine"><ShieldStar size={16} weight="duotone" /> Movies, music and anime never download programs (.exe, .bat, .msi and the like). Games are checked by Microsoft Defender when they finish.</p>
    </div>
  );
}
