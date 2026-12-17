import { useEffect, useMemo, useState } from 'react';
import { DownloadSimple, Check, ShieldWarning, ShieldCheck, ListChecks } from '@phosphor-icons/react';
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
const RES = ['4K', '1080p', '720p'];
const Seg = ({ opts, v, set }) => <div className="seg">{opts.map(([k, l]) => <button key={k} className={v === k ? 'on' : ''} aria-pressed={v === k} onClick={() => set(k)}>{l}</button>)}</div>;

// Searches your indexers through Prowlarr and sends the one you choose to qBittorrent.
export default function Releases({ query, stream, tmdbId, mediaType, sub, vpnShown = false }) {
  const { say, pickEpisodes } = useApp(), [gate, vpnSheet] = useVpnGate();
  const [d, setD] = useState({ key: '', items: [], error: null });
  const [sent, setSent] = useState({}), [res, setRes] = useState('All'), [sort, setSort] = useState('seeders'), [disk, setDisk] = useState(null);
  const key = `${stream}:${sub || ''}:${query}`, loading = d.key !== key;
  useEffect(() => {
    let live = true; setRes('All');
    api(`/releases?q=${encodeURIComponent(query)}&stream=${stream}${sub ? `&sub=${sub}` : ''}`)
      .then((xs) => live && setD({ key, error: null, items: xs.map((x) => ({ ...x, ...parseRelease(x.title) })) }))
      .catch((e) => live && setD({ key, items: [], error: e.message }));
    api('/disk').then((x) => live && setDisk(x)).catch(() => {});
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const have = useMemo(() => RES.filter((r) => d.items.some((x) => x.tags.includes(r))), [d.items]);
  const list = useMemo(() => d.items.filter((x) => res === 'All' || x.tags.includes(res))
    .sort((a, b) => (sort === 'size' ? a.size - b.size : (b.seeders || 0) - (a.seeders || 0))), [d.items, res, sort]);
  const grab = (r) => gate(async (vpnOk) => {
    setSent((s) => ({ ...s, [r.guid]: 'busy' }));
    try {
      await api('/grab', { method: 'POST', body: { downloadUrl: r.downloadUrl, magnetUrl: r.magnetUrl, size: r.size, stream, tmdbId, mediaType, vpnOk } });
      setSent((s) => ({ ...s, [r.guid]: 'done' }));
      say('ok', stream === 'games' ? `${r.name} is on its way. Defender will check it when it arrives.` : `${r.name} is on its way.`);
    } catch (e) { setSent((s) => ({ ...s, [r.guid]: null })); say('err', e.message); }
  });
  if (loading) return <div className="searching" role="status"><Lottie name="loader" size={130} /><p>Asking your indexers. This usually takes about ten seconds.</p></div>;
  if (d.error) return <div className="note err"><b>The search didn&rsquo;t finish.</b> {d.error}</div>;
  if (!d.items.length) return <div className="empty"><h3>Nothing found</h3><p>Try fewer words, or leave out the year. If this keeps happening, run the indexer finder in Settings.</p><a className="btn tile small" href="#/indexers">Indexers</a></div>;
  return (
    <div className="rels">
      {!vpnShown && <VpnBanner compact />}
      {vpnSheet}
      <div className="rel-tools">
        {have.length > 1 && <Seg v={res} set={setRes} opts={['All', ...have].map((r) => [r, r])} />}
        <Seg v={sort} set={setSort} opts={[['seeders', 'Most shared'], ['size', 'Smallest']]} />
        {disk?.free != null && <span className="rel-disk">{fmtBytes(disk.free)} free on the download drive</span>}
      </div>
      {list.map((r, i) => {
        const big = disk?.free != null && r.size > disk.free, st = sent[r.guid];
        return (
          <article className={`rel tile ${r.trust === 'low' ? 'low' : ''}`} key={r.guid + i} style={{ '--i': Math.min(i, 14) }}>
            <span className="rel-seeds" title={`${r.seeders ?? 'Unknown'} people sharing`}><span className="sig" aria-hidden="true">{[0.15, 0.4, 0.62, 0.85].map((v) => <i key={v} className={strength(r.seeders) >= v ? 'on' : ''} />)}</span><b>{r.seeders ?? '?'}</b></span>
            <div className="rel-main">
              <h4>{r.name}</h4>
              <div className="rel-tags">
                {r.trust === 'low' && <span className="warn" title={r.reasons?.join('. ')}><ShieldWarning size={13} weight="fill" />Low trust: {r.reasons?.[0]}</span>}
                {r.trust === 'known' && <span className="good" title="A release group with a long track record"><ShieldCheck size={13} weight="fill" />{r.group}</span>}
                {r.tags.map((t) => <span key={t} className={t === 'Cam' ? 'warn' : ''}>{t === 'Cam' ? 'Filmed in a cinema' : t}</span>)}
              </div>
              <p title={r.title}>{r.title}</p>
            </div>
            <div className="rel-side"><b>{fmtBytes(r.size)}</b><small>{big ? <span className="warn">Won&rsquo;t fit on your drive</span> : [r.indexer, age(r.age)].filter(Boolean).join(', ')}</small></div>
            <span className="rel-act">
            {r.pack && st !== 'done' && <button className="btn tile small rel-pick" onClick={() => pickEpisodes({ downloadUrl: r.downloadUrl, magnetUrl: r.magnetUrl, title: r.title, tmdbId, stream })} title="See the episodes in this release and download only the ones you tick"><ListChecks size={17} />Pick episodes</button>}
            <button className={`btn round ${st === 'done' ? 'done' : 'lit'}`} disabled={!!st} onClick={() => grab(r)} aria-label={st === 'done' ? 'Sent to qBittorrent' : `Download ${r.title}`}>
              {st === 'done' ? <Check size={20} weight="bold" /> : <DownloadSimple size={20} weight="bold" className={st === 'busy' ? 'bob' : ''} />}
            </button>
            </span>
          </article>
        );
      })}
    </div>
  );
}
