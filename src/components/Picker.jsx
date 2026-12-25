import { useEffect, useMemo, useRef, useState } from 'react';
import { CaretDown, Check, CheckSquare, DownloadSimple, FilmStrip, Square } from '@phosphor-icons/react';
import { api, fmtBytes } from '../api.js';
import { useApp } from '../App.jsx';
import Lottie from './Lottie.jsx';
import Sheet from './Sheet.jsx';

const epName = (f) => (f.extra ? f.file.replace(/\.[^.]+$/, '') : f.episodes.length ? `${f.season === 0 ? 'Special' : 'Episode'} ${f.episodes.join('–')}` : f.file.replace(/\.[^.]+$/, ''));

function Episode({ f, on, toggle }) {
  return (
    <li>
      <button className={`ep tile ${on ? 'on' : ''} ${f.have ? 'inlib' : ''}`} aria-pressed={on} onClick={() => toggle(f.index)} title={f.file}>
        <span className="ep-art">{f.image ? <img src={f.image} alt="" loading="lazy" /> : <FilmStrip size={26} weight="duotone" />}{f.have && <span className="ep-have">In library</span>}</span>
        <span className="ep-text">
          <b>{epName(f)}{f.absolute && f.season > 0 && f.absolute !== f.episodes[0] ? <small className="soft"> (#{f.absolute})</small> : null}</b>
          <span>{f.title || (f.matched ? '' : 'Not matched to an episode')}</span>
          <small className="soft">{fmtBytes(f.size)}</small>
        </span>
        <span className="ep-tick" aria-hidden="true">{on ? <CheckSquare size={22} weight="fill" /> : <Square size={22} />}</span>
      </button>
    </li>
  );
}

// Batch or season pack -> seasons and episodes; only ticked files download, then Sonarr files them
export default function Picker({ release, onClose }) {
  const { say } = useApp();
  const [id, setId] = useState(null), [v, setV] = useState(null), [err, setErr] = useState(null), [pick, setPick] = useState(new Set()), [extras, setExtras] = useState(false), [busy, setBusy] = useState(false);
  const started = useRef(false), sent = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // The VPN question was asked before this opened (Releases), so the file list is requested straight away
    (async () => {
      try { const r = await api('/picker', { method: 'POST', body: { ...release, vpnOk: !!release.vpnOk } }); setId(r.id); }
      catch (e) { setErr(e.message); }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!id) return undefined;
    let live = true, t;
    const poll = async () => {
      try {
        const x = await api(`/picker/${id}`);
        if (!live) return;
        setV(x);
        if (['listing', 'matching', 'downloading', 'importing'].includes(x.state)) t = setTimeout(poll, x.state === 'listing' || x.state === 'matching' ? 1500 : 4000);
      } catch (e) { if (live) setErr(e.message); }
    };
    poll(); return () => { live = false; clearTimeout(t); };
  }, [id]);
  // Closing before downloading removes the paused torrent
  const close = () => { if (id && !sent.current && v?.state !== 'downloading') api(`/picker/${id}`, { method: 'DELETE' }).catch(() => {}); onClose(); };
  const files = useMemo(() => (v?.seasons || []).flatMap((s) => s.files), [v]);
  const missing = files.filter((f) => !f.extra && f.matched && !f.have).map((f) => f.index);
  const chosen = files.filter((f) => pick.has(f.index)), bytes = chosen.reduce((a, f) => a + f.size, 0);
  const toggle = (i) => setPick((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const season = (s, on) => setPick((p) => { const n = new Set(p); for (const f of s.files) if (on) n.add(f.index); else n.delete(f.index); return n; });
  const download = async () => {
    setBusy(true);
    try { const x = await api(`/picker/${id}/download`, { method: 'POST', body: { files: [...pick] } }); sent.current = true; setV(x); say('ok', `${chosen.length} episode${chosen.length === 1 ? '' : 's'} on the way. They'll be filed in the right season when they arrive.`); setTimeout(() => setId((i) => i), 0); }
    catch (e) { say('err', e.message); } finally { setBusy(false); }
  };
  const state = v?.state, shown = (v?.seasons || []).filter((s) => s.key !== 'extras' || extras), extraCount = v?.seasons?.find((s) => s.key === 'extras')?.files.length || 0;
  return (
    <Sheet title={v?.series?.title || release.title || 'Pick episodes'} onClose={close} className="picker">
      {err ? <div className="note err" role="alert">{err}</div>
        : !v || state === 'listing' ? (
          <div className="pick-wait" role="status"><Lottie name="loader" size={120} />
            <p><b>{v?.stuck ? 'Nobody is sharing the file list' : 'Reading the file list.'}</b> {v?.stuck ? 'This release has too few seeders for qBittorrent to get its file list. Close this and pick a release with more people sharing it.' : v?.slow ? 'Still asking other people for the file list. Releases with few seeders can take a minute or two.' : 'Nothing is downloaded yet; this takes a few seconds for a magnet link.'}</p>
            {v?.stuck && <div className="ask-do"><button className="btn lit" onClick={close} data-autofocus>Close</button></div>}
          </div>
        ) : state === 'matching' ? (
          <div className="pick-wait" role="status"><Lottie name="loader" size={120} />
            <p><b>Sorting {v.files} files into seasons and episodes.</b>{v.total ? ` ${v.done} of ${v.total}` : ''}</p>
            {v.total > 0 && <div className="line" role="progressbar" aria-valuemin={0} aria-valuemax={v.total} aria-valuenow={v.done}><i style={{ transform: `scaleX(${v.done / v.total})` }} /></div>}
            {v.error && <p className="soft">{v.error} Trying again.</p>}
          </div>
        ) : state === 'downloading' || state === 'importing' || state === 'done' || state === 'failed' ? (
          <div className="pick-wait" role="status">
            {state === 'done' ? <Check size={54} weight="bold" className="ok-mark" /> : <Lottie name="loader" size={110} />}
            <p><b>{state === 'downloading' ? `Downloading ${v.chosen.length} episode${v.chosen.length === 1 ? '' : 's'}` : state === 'importing' ? 'Filing the episodes in your library' : state === 'done' ? 'Filed in your library' : 'Something went wrong'}</b>
              {state === 'downloading' && v.progress != null ? ` ${Math.round(v.progress * 100)}%` : ''}</p>
            {state === 'failed' && <p className="soft">{v.error}</p>}
            {state === 'downloading' && <div className="line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((v.progress || 0) * 100)}><i style={{ transform: `scaleX(${v.progress || 0})` }} /></div>}
            <p className="soft">You can close this. Downloads shows it too, and you&rsquo;ll get a notification when it&rsquo;s filed.</p>
            <div className="ask-do"><button className="btn lit" onClick={onClose} data-autofocus>Close</button></div>
          </div>
        ) : (
          <>
            <div className="pick-head">
              <p className="soft">{files.filter((f) => !f.extra).length} episodes in this release{v.series ? <>, matched to <b>{v.series.title}</b> in Sonarr</> : '. Sonarr doesn’t know this show, so episodes are guessed from the file names'}.</p>
              <div className="pick-tools">
                <button className="btn tile small" onClick={() => setPick(new Set(missing))} disabled={!missing.length}><CheckSquare size={16} />Select all missing ({missing.length})</button>
                {pick.size > 0 && <button className="btn quiet small" onClick={() => setPick(new Set())}>Clear</button>}
                {extraCount > 0 && <button className="btn quiet small" aria-expanded={extras} onClick={() => setExtras(!extras)}><CaretDown size={14} weight="bold" className={extras ? 'flip' : ''} />{extras ? 'Hide' : 'Show'} {extraCount} extra{extraCount === 1 ? '' : 's'}</button>}
              </div>
            </div>
            <div className="pick-body">
              {shown.map((s) => {
                const all = s.files.every((f) => pick.has(f.index)), size = s.files.reduce((a, f) => a + f.size, 0);
                return (
                  <section key={s.key} className="pick-season">
                    <header><h3>{s.label}</h3><small className="soft">{s.files.length} file{s.files.length === 1 ? '' : 's'}, {fmtBytes(size)}</small><button className="btn quiet small" onClick={() => season(s, !all)}>{all ? 'Untick season' : 'Tick season'}</button></header>
                    <ul className="eps">{s.files.map((f) => <Episode key={f.index} f={f} on={pick.has(f.index)} toggle={toggle} />)}</ul>
                  </section>
                );
              })}
            </div>
            <footer className="pick-foot">
              <p><b>{chosen.length ? `${chosen.length} file${chosen.length === 1 ? '' : 's'}` : 'Nothing ticked'}</b>{chosen.length > 0 && <span className="soft">, {fmtBytes(bytes)}</span>}</p>
              <button className="btn lit" disabled={!chosen.length || busy} onClick={download}><DownloadSimple size={18} weight="bold" />{busy ? 'Checking space' : 'Download these'}</button>
            </footer>
          </>
        )}
    </Sheet>
  );
}
