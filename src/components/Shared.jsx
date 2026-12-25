import { useState } from 'react';
import { CaretLeft, Check, Copy, DownloadSimple, ShareNetwork, UserMinus, UsersThree, Timer, Lock } from '@phosphor-icons/react';
import { api } from '../api.js';
import { useApp } from '../App.jsx';
import { load, useData } from '../lib/data.js';
import { copyText } from '../lib/vlc.js';
import Sheet from './Sheet.jsx';
import { Friends, OwnerAsks } from './People.jsx';

const LIBS = [['movies', 'Movies'], ['tv', 'Shows'], ['anime', 'Anime'], ['music', 'Music'], ['books', 'Books']];
const HOW_LONG = [[1, '1 day'], [7, '1 week'], [30, '1 month'], [90, '3 months'], [365, '1 year'], [0, 'No end']];
const WHERE = [['plex', 'Plex', 'They sign in with their own Plex account'], ['jellyfin', 'Jellyfin', 'They make a Jellyfin account'], ['radiant', 'Radiant', 'A guest view of Radiant: library and players only']];
const day = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
const list = (xs) => xs.join(', ').replace(/, ([^,]*)$/, ' and $1');

function CopyLine({ label, url, hint }) {
  const { say } = useApp(), [done, setDone] = useState(false);
  const go = async () => { if (await copyText(url)) { setDone(true); say('ok', `Copied the ${label} link.`); setTimeout(() => setDone(false), 2000); } };
  return (
    <div className="copy-line">
      <div><b>{label}</b><small className="soft">{hint}</small><code title={url}>{url}</code></div>
      <button className="btn tile small" onClick={go}>{done ? <Check size={16} weight="bold" /> : <Copy size={16} />}{done ? 'Copied' : 'Copy'}</button>
    </div>
  );
}

function ShareSheet({ onClose }) {
  const { say } = useApp();
  const [name, setName] = useState(''), [libs, setLibs] = useState(['movies', 'tv']), [days, setDays] = useState(30), [where, setWhere] = useState(['plex', 'jellyfin', 'radiant']), [dl, setDl] = useState(true);
  const [busy, setBusy] = useState(false), [err, setErr] = useState(null), [made, setMade] = useState(null);
  const flip = (xs, set, k) => set(xs.includes(k) ? xs.filter((x) => x !== k) : [...xs, k]);
  const create = async (e) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { const s = await api('/share', { method: 'POST', body: { name: name.trim(), libraries: libs, days, servers: where, downloads: dl } }); setMade(s); load('/shares').catch(() => {}); say('ok', `Made the invite for ${s.name}.`); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <Sheet title={made ? `Invite for ${made.name}` : 'Share your library'} onClose={onClose} className="share-sheet">
      {made ? (
        <div className="share-made">
          <p>Send {made.name} {made.wizarr && made.radiant ? 'these links' : 'this link'}. {made.expires ? <>Access ends on {day(made.expires)}.</> : 'Access has no end date. You can revoke it any time.'}</p>
          {made.wizarr && <CopyLine label="Plex and Jellyfin" url={made.wizarr.url} hint={`Opens a page where they sign in with Plex or make a Jellyfin account.${made.downloads ? '' : ' Downloads stay off.'}`} />}
          {made.radiant && <CopyLine label="Radiant" url={made.radiant.url} hint="Opens Radiant's guest view, where they pick a name and a password." />}
          <p className="tip"><Lock size={20} weight="duotone" />The links open only on your Wi-Fi, or anywhere once this PC is shared with them in Tailscale. Radiant&rsquo;s Sharing page shows how.</p>
          <div className="ask-do"><button className="btn lit" onClick={onClose} data-autofocus>Done</button></div>
        </div>
      ) : (
        <form className="share-form" onSubmit={create}>
          <label htmlFor="sh-name">Who is this for?</label>
          <input id="sh-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Their name" maxLength={40} autoFocus />
          <fieldset><legend>What can they watch?</legend>
            <div className="toggles">{LIBS.map(([k, l]) => <button type="button" key={k} className={`chip-toggle ${libs.includes(k) ? 'on' : ''}`} aria-pressed={libs.includes(k)} onClick={() => flip(libs, setLibs, k)}>{libs.includes(k) && <Check size={14} weight="bold" />}{l}</button>)}</div>
          </fieldset>
          <fieldset><legend>For how long?</legend>
            <div className="seg wrap">{HOW_LONG.map(([k, l]) => <button type="button" key={k} className={days === k ? 'on' : ''} aria-pressed={days === k} onClick={() => setDays(k)}>{l}</button>)}</div>
          </fieldset>
          <fieldset><legend>Where can they watch?</legend>
            <div className="where">{WHERE.map(([k, l, hint]) => (
              <label key={k} className={`tick where-opt ${where.includes(k) ? 'on' : ''}`}><input type="checkbox" checked={where.includes(k)} onChange={() => flip(where, setWhere, k)} /><span><b>{l}</b><small className="soft">{hint}</small></span></label>
            ))}</div>
          </fieldset>
          <label className="tick where-opt"><input type="checkbox" checked={dl} onChange={(e) => setDl(e.target.checked)} /><span><b>Let them save to their device</b><small className="soft">A Save button in Radiant, and Jellyfin&rsquo;s Download button. You can switch it off later.</small></span></label>
          <p className="soft share-rules">They can&rsquo;t request, search for releases, delete anything, or see your downloads, apps or settings.</p>
          {err && <div className="note err" role="alert">{err}</div>}
          <div className="ask-do"><button type="button" className="btn tile" onClick={onClose}>Cancel</button><button className="btn lit" disabled={busy || !name.trim() || !libs.length || !where.length}><ShareNetwork size={18} />{busy ? 'Making the invite' : 'Make the invite'}</button></div>
        </form>
      )}
    </Sheet>
  );
}

function Share({ s, onRevoke }) {
  const { say } = useApp();
  const [sure, setSure] = useState(false), [busy, setBusy] = useState(false), [dl, setDl] = useState(s.downloads !== false), [dlBusy, setDlBusy] = useState(false);
  const flipDl = async (on) => {
    setDlBusy(true); setDl(on);
    try { await api(`/shares/${s.id}/downloads`, { method: 'POST', body: { on } }); say('ok', on ? `${s.name} can save to their device now.` : `${s.name} can't save to their device anymore.`); load('/shares').catch(() => {}); }
    catch (e) { setDl(!on); say('err', e.message); } finally { setDlBusy(false); }
  };
  const who = [...(s.accounts || []).map((a) => `${a.name} ${a.server === 'radiant' ? 'in' : 'on'} ${({ plex: 'Plex', jellyfin: 'Jellyfin', radiant: 'Radiant' })[a.server] || a.server}`), ...(s.radiant?.joined || []).map((n) => `${n} in Radiant`)];
  const go = async () => { setBusy(true); await onRevoke(s).finally(() => setBusy(false)); };
  return (
    <li className="share tile">
      <span className="share-face" aria-hidden="true">{s.name.slice(0, 1).toUpperCase()}</span>
      <div className="share-main">
        <h3>{s.name}</h3>
        <p className="soft">{list(s.libraries.map((l) => LIBS.find(([k]) => k === l)?.[1] || l))}{' · '}{s.expired ? 'Expired' : s.expires ? `Until ${day(s.expires)}` : 'No end date'}</p>
        <p className="share-who">{who.length ? <>Using it: {list(who)}</> : s.invite?.status === 'gone' ? 'The invite link was removed.' : 'Hasn’t opened the invite yet.'}</p>
        <label className="tick share-dl"><input type="checkbox" checked={dl} disabled={dlBusy || s.expired} onChange={(e) => flipDl(e.target.checked)} /><span><DownloadSimple size={15} weight="bold" /> Can save to their device</span></label>
        {!who.length && (s.invite?.url || s.radiant?.url) && <div className="share-links">{s.invite?.url && <CopyLine label="Plex and Jellyfin" url={s.invite.url} hint="" />}{s.radiant?.url && <CopyLine label="Radiant" url={s.radiant.url} hint="" />}</div>}
      </div>
      <div className="share-do">
        {sure ? (
          <span className="confirm"><span className="soft">Remove {s.name}&rsquo;s Plex, Jellyfin and Radiant access?</span><button className="btn tile small" onClick={() => setSure(false)}>Keep</button><button className="btn danger small" disabled={busy} onClick={go}><UserMinus size={16} />{busy ? 'Revoking' : 'Revoke'}</button></span>
        ) : <button className="btn tile small" onClick={() => setSure(true)}><UserMinus size={16} />Revoke</button>}
      </div>
    </li>
  );
}

export default function Shared() {
  const { say } = useApp(), [making, setMaking] = useState(false);
  const { data, error } = useData('/shares', { every: 30000, maxAge: 5000 });
  const revoke = async (s) => {
    try { const r = await api(`/shares/${s.id}`, { method: 'DELETE' }); say('ok', `${s.name} no longer has access${r.plexJellyfin ? ` (${r.plexJellyfin} account${r.plexJellyfin > 1 ? 's' : ''} removed)` : ''}.`); load('/shares').catch(() => {}); }
    catch (e) { say('err', e.message); }
  };
  return (
    <div className="page shared">
      <header className="svc-head">
        <a className="btn quiet small" href="#/settings/share"><CaretLeft size={14} weight="bold" />Settings</a>
        <h1>Shared with</h1>
        <p className="soft">Everyone who can watch your library, until when, and a way to take it back.</p>
        <button className="btn lit" onClick={() => setMaking(true)}><ShareNetwork size={19} />Share library</button>
      </header>
      {error && <div className="note">{error}</div>}
      {!data && !error ? <ul className="shares"><li className="share tile bone" /><li className="share tile bone" /></ul>
        : data?.length ? <ul className="shares">{data.map((s) => <Share key={s.id} s={s} onRevoke={revoke} />)}</ul>
        : !error && <div className="empty"><UsersThree size={44} weight="duotone" /><h3>Not shared with anyone</h3><p>Share your library and they can watch what you pick, for as long as you pick. They never see downloads or settings. They can ask you for a title, and you decide.</p><button className="btn lit" onClick={() => setMaking(true)}><ShareNetwork size={18} />Share library</button></div>}
      <OwnerAsks />
      <Friends />
      <section className="block reach">
        <h2><Timer size={22} weight="duotone" />How guests reach you</h2>
        <ul className="steps">
          <li><b>Plex</b> works anywhere with no extra setup: Plex shares through their own Plex account.</li>
          <li><b>Jellyfin and Radiant</b> open on your Wi-Fi. Away from home, share this PC with them in Tailscale (admin page, Machines, this PC, Share). Your Tailscale rules let shared people reach only the Jellyfin and guest Radiant ports.</li>
          <li>Revoking removes their Plex share, their Jellyfin account and their Radiant login at once. Shares end by themselves on the date you chose.</li>
        </ul>
      </section>
      {making && <ShareSheet onClose={() => setMaking(false)} />}
    </div>
  );
}
