import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { langsFromTracks, langsOf } from '../lib/langs.js';
import { DownloadSimple, Check, ShieldWarning, ShieldCheck, ListChecks, Images, CaretDown, CaretLeft, CaretRight, X, ArrowSquareOut, SpeakerHigh, ClosedCaptioning, Sparkle, Lightning } from '@phosphor-icons/react';
import { useData } from '../lib/data.js';
import TorBoxSheet from './TorBoxSheet.jsx';
import { api, fmtBytes, parseRelease } from '../api.js';
import { useApp } from '../App.jsx';
import Lottie from './Lottie.jsx';
import Sheet from './Sheet.jsx';
import { confirmVpnForSession, useVpn, vpnConfirmed } from '../lib/vpn.js';

// Asked once a session while the VPN is off. Nothing is blocked: it just makes sure you know.
export function VpnAsk({ onYes, onNo }) {
  return (
    <Sheet title="Download without the VPN?" onClose={onNo} className="ask">
      <div className="ask-body">
        <ShieldWarning size={44} weight="duotone" className="ask-icon" />
        <p>The VPN is off, so your internet provider can see what qBittorrent downloads and shares. Turn on Gluetun first if you want that private.</p>
        <p className="soft">Radiant will ask again next time you open it.</p>
      </div>
      <div className="ask-do"><button className="btn tile" onClick={onNo} data-autofocus>Not now</button><button className="btn lit" onClick={onYes}>Download anyway</button></div>
    </Sheet>
  );
}
export function VpnBanner({ compact = false }) {
  const v = useVpn();
  if (!v || v.on) return null;
  return (
    <div className={`vpn-note ${compact ? 'compact' : ''}`} role="note">
      <ShieldWarning size={compact ? 18 : 22} weight="duotone" />
      <p><b>The VPN is off.</b>{!compact && <> Downloads still work, but your internet provider can see them. Fill in <code>gluetun.env</code> and start the vpn profile to turn it on.</>}</p>
    </div>
  );
}
// Wraps a download so the VPN question comes first when it needs to
export function useVpnGate() {
  const v = useVpn(), [ask, setAsk] = useState(null);
  const gate = (go) => (v && !v.on && !vpnConfirmed() ? setAsk(() => go) : go(vpnConfirmed()));
  const sheet = ask && <VpnAsk onYes={() => { confirmVpnForSession(); const go = ask; setAsk(null); go(true); }} onNo={() => setAsk(null)} />;
  return [gate, sheet];
}

const age = (d) => (d == null ? '' : d < 1 ? 'today' : d < 30 ? `${d} days old` : d < 365 ? `${Math.round(d / 30)} months old` : `${Math.round(d / 365)} years old`);
const strength = (s) => Math.min(1, Math.log10((s || 0) + 1) / 2.6);
const RES = ['4K', '1080p', '720p'], VIDEO = ['movies', 'tv', 'anime'];
const Seg = ({ opts, v, set }) => <div className="seg">{opts.map(([k, l]) => <button key={k} className={v === k ? 'on' : ''} aria-pressed={v === k} onClick={() => set(k)}>{l}</button>)}</div>;

// The pictures on a release's page at its indexer (screenshots, cover). Each row checks when it comes into view,
// three at a time, and the answer is kept for the session, so opening the strip afterwards is instant.
const picCache = new Map(), picWait = new Map(), picWatch = new Map(), picQueue = [];
let picBusy = 0;
function pumpPics() {
  while (picBusy < 3 && picQueue.length) {
    const [info, done, tries = 0] = picQueue.shift(); picBusy++;
    api(`/releases/pictures?u=${encodeURIComponent(info)}`).catch((e) => ({ pictures: [], error: e.message }))
      .then((x) => {
        // Slow pages (behind a bot check) are worked on by the server; ask again shortly, without holding a slot
        // Keep asking while a row for it is on screen; once nobody is looking, forget it so it's checked afresh later
        if (x.pending) {
          setTimeout(() => { if (picWatch.get(info) > 0) { picQueue.push([info, done, tries + 1]); pumpPics(); } else picWait.delete(info); }, 4000);
          return;
        }
        picCache.set(info, x); picWait.delete(info); done(x);
      })
      .finally(() => { picBusy--; pumpPics(); });
  }
}
const checkPics = (info) => {
  if (picCache.has(info)) return Promise.resolve(picCache.get(info));
  if (!picWait.has(info)) picWait.set(info, new Promise((done) => { picQueue.push([info, done]); pumpPics(); }));
  return picWait.get(info);
};
// The button appears only once the page is known to have pictures
function PicButton({ info, on, toggle }) {
  const ref = useRef(null), [d, setD] = useState(() => picCache.get(info) || null), [asked, setAsked] = useState(false);
  useEffect(() => {
    if (d || !ref.current) return undefined;
    let live = true;
    let watching = false;
    const watch = (on) => { if (on === watching) return; watching = on; picWatch.set(info, (picWatch.get(info) || 0) + (on ? 1 : -1)); };
    const io = new IntersectionObserver(([e]) => {
      watch(e.isIntersecting);
      if (e.isIntersecting) { setAsked(true); checkPics(info).then((x) => live && setD(x)); }
    }, { rootMargin: '300px 0px' });
    io.observe(ref.current);
    return () => { live = false; watch(false); io.disconnect(); };
  }, [info]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = d?.pictures?.length || 0;
  if (!n) return <span ref={ref} className={`rel-picslot ${asked && !d ? 'checking' : ''}`} title={asked && !d ? 'Looking for screenshots on this release’s page' : undefined}>{asked && !d && <><Images size={15} />Checking</>}</span>;
  return (
    <button className={`btn tile small rel-picbtn ${on ? 'on' : ''}`} aria-expanded={on} onClick={toggle} title="See the screenshots posted with this release">
      <Images size={17} />Pictures<b className="rel-picn">{n}</b><CaretDown size={13} weight="bold" className={on ? 'flip' : ''} />
    </button>
  );
}
function RelPics({ info }) {
  const [d, setD] = useState(() => picCache.get(info) || null), [big, setBig] = useState(null);
  useEffect(() => {
    if (d) return undefined;
    let live = true;
    checkPics(info).then((x) => live && setD(x));
    return () => { live = false; };
  }, [info]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (big == null) return undefined;
    const n = d.pictures.length;
    const k = (e) => {
      if (!['Escape', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.key === 'Escape') setBig(null); else setBig((i) => (i + (e.key === 'ArrowRight' ? 1 : n - 1)) % n);
    };
    addEventListener('keydown', k, true); return () => removeEventListener('keydown', k, true);
  }, [big, d]);
  if (!d) return <div className="rel-pics"><div className="rel-strip">{[0, 1, 2, 3].map((i) => <span key={i} className="rel-shot bone" />)}</div></div>;
  if (d.error) return <div className="rel-pics"><p className="soft">{d.error}</p></div>;
  if (!d.pictures.length) return <div className="rel-pics"><p className="soft">This release&rsquo;s page has no pictures. <a href={info} target="_blank" rel="noreferrer noopener">Open the page<ArrowSquareOut size={14} /></a></p></div>;
  return (
    <div className="rel-pics">
      <div className="rel-strip">{d.pictures.map((src, i) => (
        <button key={src} className="rel-shot" style={{ '--i': i }} onClick={() => setBig(i)} aria-label={`Picture ${i + 1} of ${d.pictures.length}`}>
          <img src={src} alt="" loading="lazy" decoding="async" onError={(e) => e.currentTarget.parentElement.classList.add('gone')} />
        </button>))}
      </div>
      <a className="rel-page soft" href={info} target="_blank" rel="noreferrer noopener">From the indexer&rsquo;s page<ArrowSquareOut size={13} /></a>
      {big != null && createPortal(
        <div className="shot-view" role="dialog" aria-modal="true" aria-label="Picture" onClick={() => setBig(null)}>
          <img src={d.pictures[big]} alt="" onClick={(e) => e.stopPropagation()} />
          {d.pictures.length > 1 && <>
            <button className="shot-nav l" aria-label="Previous" onClick={(e) => { e.stopPropagation(); setBig((big + d.pictures.length - 1) % d.pictures.length); }}><CaretLeft size={26} weight="bold" /></button>
            <button className="shot-nav r" aria-label="Next" onClick={(e) => { e.stopPropagation(); setBig((big + 1) % d.pictures.length); }}><CaretRight size={26} weight="bold" /></button>
          </>}
          <span className="shot-count">{big + 1} / {d.pictures.length}</span>
          <button className="shot-x" aria-label="Close" onClick={() => setBig(null)}><X size={22} weight="bold" /></button>
        </div>, document.body)}
    </div>
  );
}

// Audio choices that mean something for every result. For anime "English" means a dub, which is searched for too.
const AUDIO = [['any', 'Any audio'], ['original', 'Original language'], ['English', 'English'], ['dual', 'Dual audio'], ['Hindi', 'Hindi']];
function audioFits(x, aud, anime) {
  const l = x.lang;
  if (aud === 'any' || !l) return true;
  if (aud === 'original') return anime ? l.audio.includes('Japanese') && !(l.audio.includes('English') && !l.multi) : l.audio.includes('English');
  if (aud === 'dual') return l.multi;
  if (aud === 'English' && anime) return !l.guess && (l.audio.includes('English') || /\b(dub|dubbed|english dub)\b/i.test(x.title));
  return l.audio.includes(aud) && !(anime && l.guess && aud !== 'Japanese');
}
// Groups for a show's results, in the order they're shown
// The clear choice in a list: the highest score, if it has people sharing it
const topOf = (xs, free) => { let t = null; for (const x of xs) if ((x.score ?? -99) > 2 && (x.seeders || 0) >= 2 && !(free != null && x.size > free) && (!t || x.score > t.score)) t = x; return t?.guid || null; };
const BY = { best: (a, b) => (b.score ?? 0) - (a.score ?? 0) || (b.seeders || 0) - (a.seeders || 0), seeders: (a, b) => (b.seeders || 0) - (a.seeders || 0), size: (a, b) => a.size - b.size };

function groupsOf(items, season, sort) {
  const g = { whole: [], eps: [], packs: [], extra: [], other: [] };
  for (const x of items) {
    const p = x.place;
    if (!p) { g.other.push(x); continue; }
    if (season !== 'all' && !x.fits) { g.other.push(x); continue; }
    if (p.kind === 'other' || p.kind === 'unknown') g.other.push(x);
    else if (p.kind === 'movie' || p.kind === 'special') (season === 'other' ? g.eps : g.extra).push(x);
    else if (p.kind === 'complete') g.packs.push(x);
    else if (p.kind === 'season') g.whole.push(x);
    else g.eps.push(x);
  }
  const tie = BY[sort] || BY.seeders;
  g.eps.sort((a, b) => (a.place.season ?? 99) - (b.place.season ?? 99) || (a.place.episode ?? 9999) - (b.place.episode ?? 9999) || tie(a, b));
  g.whole.sort((a, b) => (a.place.season ?? 99) - (b.place.season ?? 99) || tie(a, b));
  return g;
}

// Searches your indexers through Prowlarr and sends the one you choose to qBittorrent.
// For a show (tmdbId), a season and episode picker narrows the search and puts every result in its place.
export default function Releases({ query, stream, tmdbId, mediaType, sub, vpnShown = false, smart = true, source = 'indexers', onIndexers }) {
  const fromTb = source === 'torbox';
  const { say, pickEpisodes, guest } = useApp(), [gate, vpnSheet] = useVpnGate();
  const show = smart && mediaType === 'tv' && tmdbId && (stream === 'tv' || stream === 'anime'), anime = stream === 'anime';
  const [season, setSeason] = useState('all'), [mode, setMode] = useState('season'), [episode, setEpisode] = useState(1), [seasons, setSeasons] = useState(null), [more, setMore] = useState(false);
  const [d, setD] = useState({ key: '', items: [], error: null });
  const [moreTb, setMoreTb] = useState(false);
  const [sent, setSent] = useState({}), [shown, setShown] = useState({}), [res, setRes] = useState('All'), [aud, setAud] = useState('any'), [sort, setSort] = useState('best'), [disk, setDisk] = useState(null);
  // TorBox: which releases it already has, and the one being opened
  const { data: tb } = useData('/torbox', { maxAge: 60000 }), [cached, setCached] = useState(() => new Set()), [tbOpen, setTbOpen] = useState(null), [tbMode, setTbMode] = useState('choose');
  const dub = show && anime && (aud === 'English' || aud === 'dual');
  const pick = show ? `smart:${season}:${season !== 'all' && season !== 'other' && mode === 'episode' ? episode : ''}:${dub ? 'dub' : ''}` : '';
  const key = `${source}:${stream}:${sub || ''}:${query}:${pick}`, loading = d.key !== key;
  useEffect(() => {
    let live = true; setRes('All'); setMore(false);
    const q = new URLSearchParams({ q: query, stream });
    if (fromTb) { q.set('source', 'torbox'); if (tmdbId) q.set('tmdbId', tmdbId); if (mediaType) q.set('mediaType', mediaType); }
    if (sub) q.set('sub', sub);
    if (show) {
      q.set('place', '1'); q.set('tmdbId', tmdbId);
      if (season !== 'all') q.set('season', season);
      if (season !== 'all' && season !== 'other' && mode === 'episode') q.set('episode', episode);
      if (dub) q.set('audio', 'dub');
    }
    // TorBox: the first cached copies come back quickly; while indexers are still answering, ask again for the rest
    let polls = 0, pollT;
    const load = () => api(`/releases?${q}`)
      .then((r) => {
        if (!live) return;
        if (fromTb && r.more && polls++ < 8) pollT = setTimeout(load, 2500);
        setMoreTb(!!(fromTb && r.more));
        const xs = Array.isArray(r) ? r : r.items;
        if (r.show) setSeasons(r.show.seasons);
        if (fromTb) setCached(new Set(xs.map((x) => x.hash)));
        setD({ key, error: null, items: xs.map((x) => ({ ...x, ...parseRelease(x.title), lang: VIDEO.includes(stream) ? langsOf(x.title, { anime }) : null })) });
      })
      .catch((e) => live && setD({ key, items: [], error: e.message }));
    load();
    if (!guest) api('/disk').then((x) => live && setDisk(x)).catch(() => {});
    return () => { live = false; clearTimeout(pollT); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  // TorBox list: the real audio and subtitle languages of the top releases, read from the files (filled in as they come)
  const [langs, setLangs] = useState({});
  useEffect(() => {
    if (!fromTb || loading || !d.items.length) return undefined;
    let live = true, t, tries = 0;
    const top = [...d.items].sort(BY[sort] || BY.seeders).slice(0, 8).map((x) => ({ hash: x.hash, magnetUrl: x.magnetUrl }));
    const ask = async () => {
      const got = await api('/torbox/langs', { method: 'POST', body: { items: top } }).catch(() => null);
      if (!live || !got) return;
      setLangs((o) => ({ ...o, ...Object.fromEntries(Object.entries(got).filter(([, v]) => v && v !== 'pending')) }));
      if (Object.values(got).includes('pending') && ++tries < 20) t = setTimeout(ask, 2500);
    };
    ask();
    return () => { live = false; clearTimeout(t); };
  }, [fromTb, loading, d.items]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (fromTb || !tb?.connected || loading) return undefined;
    const hashes = d.items.map((x) => x.hash).filter(Boolean);
    if (!hashes.length) return undefined;
    let live = true;
    api('/torbox/cached', { method: 'POST', body: { hashes } }).then((x) => live && setCached(new Set(x.cached))).catch(() => {});
    return () => { live = false; };
  }, [tb?.connected, d.items, loading]);
  const have = useMemo(() => RES.filter((r) => d.items.some((x) => x.tags.includes(r))), [d.items]);
  const extraLangs = useMemo(() => {
    const n = new Map();
    for (const x of d.items) for (const a of x.lang && !x.lang.guess ? x.lang.audio : []) if (!['English', 'Japanese', 'Hindi'].includes(a)) n.set(a, (n.get(a) || 0) + 1);
    return [...n].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([a]) => [a, a]);
  }, [d.items]);
  const items = useMemo(() => (Object.keys(langs).length ? d.items.map((x) => (langs[x.hash]?.read ? { ...x, lang: langsFromTracks(langs[x.hash]) } : x)) : d.items), [d.items, langs]);
  const list = useMemo(() => items.filter((x) => (res === 'All' || x.tags.includes(res)) && audioFits(x, aud, anime))
    .sort(BY[sort] || BY.seeders), [items, res, aud, sort, anime]);
  const groups = useMemo(() => (show ? groupsOf(list, season, sort) : null), [list, season, show, sort]);
  // One "Best pick" per list on screen
  const picks = useMemo(() => new Set(show && groups ? [groups.packs, groups.whole, groups.eps, groups.extra].map((xs) => topOf(xs, disk?.free)) : [topOf(list, disk?.free)]), [show, groups, list, disk?.free]);
  const grab = (r) => gate(async (vpnOk) => {
    setSent((s) => ({ ...s, [r.guid]: 'busy' }));
    try {
      const res = await api('/grab', { method: 'POST', body: { downloadUrl: r.downloadUrl, magnetUrl: r.magnetUrl, size: r.size, stream, tmdbId, mediaType, vpnOk, title: r.title, episodes: r.place?.episode != null ? (r.place.episodeTo ?? r.place.episode) - r.place.episode + 1 : r.place?.season != null ? (seasons || []).filter((x) => x.n >= r.place.season && x.n <= (r.place.seasonTo ?? r.place.season)).reduce((a, x) => a + (x.episodes || 0), 0) || 1 : 1 } });
      setSent((s) => ({ ...s, [r.guid]: 'done' }));
      say(res?.warn ? 'warn' : 'ok', (stream === 'games' ? `${r.name} is on its way. Defender will check it when it arrives.` : `${r.name} is on its way.`) + (res?.warn ? ` ${res.warn}` : ''));
    } catch (e) { setSent((s) => ({ ...s, [r.guid]: null })); say('err', e.message); }
  });

  const sList = (seasons || []).filter((x) => x.n > 0), cur = sList.find((x) => x.n === Number(season));
  const sName = (x) => { const n = String(x.name || '').replace(/^S\d+\s*•\s*/, ''); return /^(season|series)\s*\d+$/i.test(n) ? `Season ${x.n}` : `${x.n}. ${n}`; };
  const picker = show && (
    <div className="ep-pick">
      <label className="rel-aud"><span className="sr">Season</span>
        <select value={season} onChange={(e) => { setSeason(e.target.value); setEpisode(1); }} aria-label="Season">
          <option value="all">All seasons</option>
          {sList.map((x) => <option key={x.n} value={x.n}>{sName(x)}{x.episodes ? ` (${x.episodes} episodes)` : ''}</option>)}
          <option value="other">Movies and specials</option>
        </select><CaretDown size={13} weight="bold" />
      </label>
      {season !== 'all' && season !== 'other' && <Seg v={mode} set={setMode} opts={[['season', 'Whole season'], ['episode', 'One episode']]} />}
      {season !== 'all' && season !== 'other' && mode === 'episode' && (
        <label className="rel-aud"><span className="sr">Episode</span>
          <select value={episode} onChange={(e) => setEpisode(Number(e.target.value))} aria-label="Episode">
            {Array.from({ length: Math.max(1, cur?.episodes || 24) }, (_, i) => <option key={i + 1} value={i + 1}>Episode {i + 1}</option>)}
          </select><CaretDown size={13} weight="bold" />
        </label>
      )}
    </div>
  );
  const tools = (
    <div className="rel-tools">
      {have.length > 1 && <Seg v={res} set={setRes} opts={['All', ...have].map((r) => [r, r])} />}
      <Seg v={sort} set={setSort} opts={[['best', 'Best first'], ['seeders', 'Most shared'], ['size', 'Smallest']]} />
      {VIDEO.includes(stream) && (
        <label className="rel-aud"><SpeakerHigh size={16} weight="duotone" /><span className="sr">Audio</span>
          <select value={aud} onChange={(e) => setAud(e.target.value)} aria-label="Audio language">
            {[...AUDIO.map(([k, l]) => [k, k === 'original' ? `${l}${anime ? ' (Japanese)' : ''}` : k === 'English' && anime ? 'English dub' : l]), ...extraLangs].map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select><CaretDown size={13} weight="bold" />
        </label>
      )}
      {!guest && disk?.free != null && <span className="rel-disk">{fmtBytes(disk.free)} free on the download drive</span>}
    </div>
  );
  const row = (r, i) => {
    const big = !guest && disk?.free != null && r.size > disk.free, tight = !big && !guest && disk?.free != null && r.size + 10 * 1024 ** 3 > disk.free, st = sent[r.guid];
    const tidy = r.place?.label ? `${r.place.label}${r.place.sure ? '' : ' (probably)'}` : null;
    return (
      <article className={`rel tile ${r.trust === 'low' ? 'low' : ''} ${picks.has(r.guid) ? 'best' : ''}`} key={r.guid + i} style={{ '--i': Math.min(i, 14) }}>
        <span className="rel-seeds" title={`${r.seeders ?? 'Unknown'} people sharing`}><span className="sig" aria-hidden="true">{[0.15, 0.4, 0.62, 0.85].map((v) => <i key={v} className={strength(r.seeders) >= v ? 'on' : ''} />)}</span><b>{r.seeders ?? '?'}</b></span>
        <div className="rel-main">
          <h4>{tidy || r.name}</h4>
          <div className="rel-tags">
            {cached.has(r.hash) && <span className="tbc" title="TorBox has this: instant play, full-speed save"><Lightning size={12} weight="fill" />Cached</span>}
            {picks.has(r.guid) && <span className="bestpick" title={r.why?.length ? `Why: ${r.why.join(', ')}` : 'The strongest choice here'}><Sparkle size={13} weight="fill" />Best pick{r.why?.length ? <em>{r.why.slice(0, 3).join(' · ')}</em> : null}</span>}
            {r.place?.group && <span className="grp">{r.place.group}</span>}
            {r.trust === 'low' && <span className="warn" title={r.reasons?.join('. ')}><ShieldWarning size={13} weight="fill" />Low trust: {r.reasons?.[0]}</span>}
            {r.trust === 'known' && <span className="good" title="A release group with a long track record"><ShieldCheck size={13} weight="fill" />{r.group}</span>}
            {r.tags.map((t) => <span key={t} className={t === 'Cam' ? 'warn' : ''}>{t === 'Cam' ? 'Filmed in a cinema' : t}</span>)}
            {r.lang && <span className={`lang ${r.lang.guess ? 'guess' : ''} ${r.lang.multi ? 'multi' : ''} ${r.lang.real ? 'real' : ''}`} title={r.lang.real ? `Read from the file. Audio: ${r.lang.audio.join(', ') || 'unlabelled'}` : r.lang.guess ? `The release name doesn't say. Releases like this are usually ${r.lang.audio[0]}.` : `Audio: ${r.lang.audio.join(', ') || 'several languages'}${r.lang.more ? ' and more' : ''}`}>
              <SpeakerHigh size={13} weight="fill" />{r.lang.audio.length ? r.lang.audio.join(' · ') : 'Several languages'}{r.lang.more && r.lang.audio.length ? ' +' : ''}{r.lang.guess ? ' (probably)' : ''}
            </span>}
            {r.lang?.subs.length > 0 && <span className="lang subs" title="Subtitles"><ClosedCaptioning size={13} weight="fill" />{r.lang.subs[0] === 'Yes' ? 'Subtitles' : `${r.lang.subs.join(' · ')} subs`}</span>}
          </div>
          <p title={r.title}>{r.title}</p>
        </div>
        <div className="rel-side"><b>{fmtBytes(r.size)}</b><small>{big ? <span className="warn">Won&rsquo;t fit on your drive</span> : tight ? <span className="warn">Fits, but leaves under 10 GB free</span> : [r.indexer, age(r.age)].filter(Boolean).join(', ')}</small></div>
        <span className="rel-act">
          {r.info && <PicButton info={r.info} on={!!shown[r.guid]} toggle={() => setShown((o) => ({ ...o, [r.guid]: !o[r.guid] }))} />}
          {fromTb ? <>
            <button className="btn round tb-btn hot tb-play" onClick={() => { setTbMode('play'); setTbOpen(r); }} aria-label={`Stream ${r.title} from TorBox`} title="Stream now, straight from TorBox"><Lightning size={20} weight="fill" /></button>
            <button className="btn round lit" onClick={() => { setTbMode(guest ? 'device' : 'save'); setTbOpen(r); }} aria-label={guest ? `Download ${r.title} to this device` : `Save ${r.title} to your library`} title={guest ? 'Download to this device, straight from TorBox' : 'Save to your library at full speed, no seeding'}><DownloadSimple size={20} weight="bold" /></button>
          </> : <>
          {(r.place ? ['season', 'complete', 'batch'].includes(r.place.kind) : r.pack) && st !== 'done' && <button className="btn tile small rel-pick" onClick={() => gate((vpnOk) => pickEpisodes({ downloadUrl: r.downloadUrl, magnetUrl: r.magnetUrl, title: r.title, tmdbId, stream, vpnOk }))} title="See the episodes in this release and download only the ones you tick"><ListChecks size={17} />Pick episodes</button>}
          {tb?.connected && <button className={`btn round tb-btn ${cached.has(r.hash) ? 'hot' : ''}`} onClick={() => { setTbMode('choose'); setTbOpen(r); }} aria-label={cached.has(r.hash) ? `Cached on TorBox: play or save ${r.title}` : `Send ${r.title} to TorBox`} title={cached.has(r.hash) ? 'Cached on TorBox: play now or save at full speed' : 'Not cached: TorBox fetches it first'}><Lightning size={19} weight={cached.has(r.hash) ? 'fill' : 'bold'} /></button>}
          <button className={`btn round ${st === 'done' ? 'done' : 'lit'}`} disabled={!!st} onClick={() => grab(r)} aria-label={st === 'done' ? 'Sent to qBittorrent' : `Download ${r.title}`}>
            {st === 'done' ? <Check size={20} weight="bold" /> : <DownloadSimple size={20} weight="bold" className={st === 'busy' ? 'bob' : ''} />}
          </button>
          </>}
        </span>
        {shown[r.guid] && <RelPics info={r.info} />}
      </article>
    );
  };
  const head = (
    <>
      {!vpnShown && !fromTb && <VpnBanner compact />}
      {vpnSheet}
      {tbOpen && <TorBoxSheet mode={tbMode} r={tbOpen} cached={cached.has(tbOpen.hash)} stream={stream} tmdbId={tmdbId} mediaType={mediaType} canSave={!!tb?.canSave} onClose={() => setTbOpen(null)} />}
      {picker}
      {fromTb && moreTb && d.items.length > 0 && <p className="soft tb-more"><span className="tb-dot" />Finding more cached copies…</p>}
      {show && season !== 'all' && season !== 'other' && mode === 'season' && <p className="soft ep-tip">For a whole season, a season pack is easiest. If there isn&rsquo;t one, pick <b>One episode</b> and get them one by one.</p>}
    </>
  );
  if (loading) return <div className="rels">{head}<div className="searching" role="status"><Lottie name="loader" size={130} /><p>{show && season !== 'all' ? 'Searching a few ways at once for what you picked.' : 'Asking your indexers. This usually takes about ten seconds.'}</p></div></div>;
  if (d.error && fromTb) return <div className="rels">{head}<div className="empty"><h3>TorBox search didn&rsquo;t work</h3><p>{d.error}</p>{/set up|api key|accept/i.test(d.error) && !guest ? <a className="btn tile small" href="#/settings/torbox">TorBox settings</a> : onIndexers && <button className="btn lit small" onClick={onIndexers}>Search indexers</button>}</div></div>;
  if (d.error) return <div className="rels">{head}<div className="note err"><b>The search didn&rsquo;t finish.</b> {d.error}</div></div>;
  if (!d.items.length && fromTb && moreTb) return <div className="rels">{head}<div className="empty"><h3>Still looking</h3><p>Your indexers are slow to answer this one. Cached copies show here as soon as they arrive.</p></div></div>;
  if (!d.items.length && fromTb) return <div className="rels">{head}<div className="empty"><h3>{d.error ? 'TorBox search didn’t work' : 'Not on TorBox yet'}</h3><p>{d.error || (onIndexers ? 'TorBox has no cached copy of this one. Your indexers can still find it.' : 'TorBox has no cached copy of this one yet. Try again later, or ask the owner for it.')}</p>{/set up|api key/i.test(d.error || '') && !guest ? <a className="btn tile small" href="#/settings/torbox">TorBox settings</a> : onIndexers && <button className="btn lit small" onClick={onIndexers}>Search indexers</button>}</div></div>;
  if (!d.items.length) return <div className="rels">{head}<div className="empty"><h3>Nothing found</h3><p>Try fewer words, or leave out the year. If this keeps happening, run the indexer finder in Settings.</p><a className="btn tile small" href="#/indexers">Indexers</a></div></div>;
  const block = (title, xs, note) => xs.length > 0 && <section className="rel-group" key={title}><h3>{title}<small>{xs.length}</small></h3>{note && <p className="soft">{note}</p>}{xs.map(row)}</section>;
  return (
    <div className="rels">
      {head}
      {tools}
      {!show ? list.map(row) : (
        <>
          {block(season === 'all' ? 'Complete series and multi-season packs' : 'Packs that include this season', groups.packs)}
          {block(season === 'all' ? 'Whole seasons' : 'Whole season', groups.whole)}
          {block(season === 'other' ? 'Movies and specials' : mode === 'episode' && season !== 'all' ? `Episode ${episode}` : 'Episodes', groups.eps)}
          {block('Movies and specials', groups.extra)}
          {!list.some((x) => x.fits !== false && x.place && !['other', 'unknown'].includes(x.place.kind)) && season !== 'all' && <div className="empty"><h3>Nothing matched exactly</h3><p>No result was clearly {season === 'other' ? 'a movie or special' : `from ${cur ? sName(cur) : 'this season'}`}. Check Other results below: some groups name things their own way.</p></div>}
          {groups.other.length > 0 && (
            <section className="rel-group other">
              <button className="btn tile small" onClick={() => setMore(!more)} aria-expanded={more}>{more ? 'Hide' : 'Show'} other results ({groups.other.length})</button>
              <p className="soft">{season === 'all' ? 'Radiant couldn’t tell where these belong, or they look like a different show.' : 'Other seasons, things Radiant couldn’t place, and other shows with similar names.'}</p>
              {more && groups.other.map(row)}
            </section>
          )}
        </>
      )}
    </div>
  );
}
