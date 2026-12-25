import { useEffect, useState } from 'react';
import { Trash } from '@phosphor-icons/react';
import { api, fmtBytes } from '../api.js';
import { stale } from '../lib/data.js';
import { useApp } from '../App.jsx';
import { forget } from '../lib/play.js';
import Sheet from './Sheet.jsx';

// Says exactly what will go, then deletes it from the PC.
export default function DeleteSheet({ what, onClose, onDone }) {
  const { say } = useApp(), [plan, setPlan] = useState(null), [err, setErr] = useState(null), [busy, setBusy] = useState(false), [whole, setWhole] = useState(false);
  // Books, albums and audiobooks are deleted by their files; movies and shows by their id
  const byFiles = !!what.files, which = what.hash ? { hash: what.hash } : { type: what.type, id: what.id };
  const look = () => (byFiles ? api('/remove/files', { method: 'POST', body: { files: what.files, title: what.title, dry: true, whole } }) : api(`/remove?${new URLSearchParams(which)}`));
  useEffect(() => {
    let live = true;
    look().then((x) => live && setPlan(x)).catch((e) => {
      if (!live) return;
      // Already gone (deleted elsewhere, or moved): take it off the lists now
      if (/isn.t there any more/i.test(e.message)) { stale('/books', '/audio', '/library'); setErr('gone'); } else setErr(e.message);
    });
    return () => { live = false; };
  }, [whole]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = async () => {
    setBusy(true);
    try { const done = await (byFiles ? api('/remove/files', { method: 'POST', body: { files: what.files, title: what.title, whole } }) : api('/remove', { method: 'POST', body: which })); if (what.id) forget(what.type, what.id); onDone(done); }
    catch (e) { setBusy(false); say('err', e.message); }
  };
  return (
    <Sheet title={`Delete ${plan?.title || what.title}?`} onClose={busy ? () => {} : onClose} className="doom">
      {err === 'gone' ? <p>It&rsquo;s already gone from your PC, so there&rsquo;s nothing to delete. It&rsquo;s been taken off your library.</p>
        : err ? <div className="note">{err}</div> : !plan ? <p className="soft">Checking what belongs to it</p> : (
        <>
          {!plan.blocked && <p>This deletes it from your PC{plan.bytes > 0 && <> and frees <b>{fmtBytes(plan.bytes)}</b></>}. You can&rsquo;t undo it.</p>}
          {plan.pack && (plan.pack.split
            ? <div className="seg doom-pick" role="group" aria-label="What to delete"><button className={!whole ? 'on' : ''} aria-pressed={!whole} onClick={() => { setPlan(null); setWhole(false); }}>Only this {what.files?.length > 1 ? 'one' : 'file'}</button><button className={whole ? 'on' : ''} aria-pressed={whole} onClick={() => { setPlan(null); setWhole(true); }}>The whole download ({plan.pack.total})</button></div>
            : <p className="note">This came in one download with {plan.pack.others} other file{plan.pack.others > 1 ? 's' : ''}. Radiant can only delete the whole download here.</p>)}
          <ul>{plan.items.map((x) => <li key={x}><Trash size={16} /><span>{x}</span></li>)}</ul>
          {plan.left?.length > 0 && (
            <div className="note">
              {plan.blocked ? 'No download or app owns these files, so Radiant can’t delete them. Delete them in File Explorer:' : 'Radiant can’t delete these, because no download or app owns them. Delete them in File Explorer:'}
              <ul className="left">{plan.left.slice(0, 6).map((x) => <li key={x}><code>{x}</code></li>)}{plan.left.length > 6 && <li>and {plan.left.length - 6} more</li>}</ul>
            </div>
          )}
        </>
      )}
      <footer>
        <button className="btn tile" onClick={onClose} disabled={busy} data-autofocus>Keep it</button>
        <button className="btn danger" onClick={go} disabled={!plan || plan.blocked || busy || !!err}><Trash size={18} />{busy ? 'Deleting' : 'Delete'}</button>
      </footer>
    </Sheet>
  );
}
