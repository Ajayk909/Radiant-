import { useState } from 'react';
import { ArrowsClockwise, FileZip, GameController, ShieldCheck, ShieldWarning, Hourglass, WarningCircle } from '@phosphor-icons/react';
import { api, fmtBytes } from '../api.js';
import { useApp } from '../App.jsx';
import { load, useData } from '../lib/data.js';

export const SCAN = {
  clean: [ShieldCheck, 'good', 'Defender found nothing'],
  threat: [ShieldWarning, 'bad', 'Defender found a threat'],
  error: [WarningCircle, 'warn', "The scan didn't finish"],
  queued: [Hourglass, 'wait', 'Waiting for Defender'],
  none: [Hourglass, 'wait', 'Not scanned yet'],
};
const when = (t) => { const d = (Date.now() - t) / 864e5; return d < 1 ? 'today' : d < 2 ? 'yesterday' : `${Math.round(d)} days ago`; };

export function ScanBadge({ scan }) {
  const [I, tone, text] = SCAN[scan?.status] || SCAN.none;
  return <span className={`scan ${tone}`}><I size={15} weight="fill" />{text}{scan?.status === 'threat' && scan.threats?.length ? `: ${scan.threats.join(', ')}` : ''}</span>;
}

// Games in the media folder's games folder, each with what Microsoft Defender made of it.
export default function GamesHere() {
  const { say } = useApp(), { data, error, loading } = useData('/games', { every: 15000, maxAge: 5000 }), [busy, setBusy] = useState({});
  const rescan = async (g) => {
    setBusy((b) => ({ ...b, [g.name]: true }));
    try { await api('/games/scan', { method: 'POST', body: { name: g.name } }); say('ok', `Defender will check ${g.name} within two minutes.`); load('/games').catch(() => {}); }
    catch (e) { say('err', e.message); } finally { setBusy((b) => ({ ...b, [g.name]: false })); }
  };
  return (
    <section className="block">
      <h2>Downloaded games</h2>
      {loading ? <div className="games">{[0, 1].map((i) => <div key={i} className="game tile bone" />)}</div>
        : error && !data ? <div className="note err">{error}</div>
        : !data.length ? <div className="empty"><h3>No games yet</h3><p>Finished game downloads land in the games folder (media/games). Microsoft Defender checks each one, and the result shows here.</p></div>
        : <div className="games">{data.map((g) => (
          <article key={g.name} className={`game tile ${g.scan?.status === 'threat' ? 'bad' : ''}`}>
            <span className="game-ic"><GameController size={26} weight="duotone" /></span>
            <div className="game-main">
              <h3 title={g.name}>{g.name}</h3>
              <p className="soft num">{fmtBytes(g.size)}, added {when(g.added)}</p>
              <p className="game-tags">
                <ScanBadge scan={g.scan} />
                {g.archives > 0 && <span className="scan wait"><FileZip size={15} weight="fill" />Ready to extract ({g.archives} archive{g.archives > 1 ? 's' : ''})</span>}
                {g.setup && <span className="scan">Has an installer</span>}
              </p>
            </div>
            <div className="dl-do">
              <button className="btn round tile" title="Scan again" aria-label={`Scan ${g.name} again`} disabled={busy[g.name] || g.scan?.status === 'queued'} onClick={() => rescan(g)}><ArrowsClockwise size={18} className={busy[g.name] ? 'spin' : ''} /></button>
            </div>
          </article>))}</div>}
    </section>
  );
}
