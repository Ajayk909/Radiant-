import { useEffect, useState } from 'react';
import { Trash } from '@phosphor-icons/react';
import { api, fmtBytes } from '../api.js';
import { useApp } from '../App.jsx';
import { forget } from '../lib/play.js';
import Sheet from './Sheet.jsx';

// Says exactly what will go, then deletes it from the PC.
export default function DeleteSheet({ what, onClose, onDone }) {
  const { say } = useApp(), [plan, setPlan] = useState(null), [err, setErr] = useState(null), [busy, setBusy] = useState(false);
  const which = what.hash ? { hash: what.hash } : { type: what.type, id: what.id };
  useEffect(() => {
    let live = true;
    api(`/remove?${new URLSearchParams(which)}`).then((x) => live && setPlan(x)).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const go = async () => {
    setBusy(true);
    try { const done = await api('/remove', { method: 'POST', body: which }); if (what.id) forget(what.type, what.id); onDone(done); }
    catch (e) { setBusy(false); say('err', e.message); }
  };
  return (
    <Sheet title={`Delete ${plan?.title || what.title}?`} onClose={busy ? () => {} : onClose} className="doom">
      {err ? <div className="note">{err}</div> : !plan ? <p className="soft">Checking what belongs to it</p> : (
        <>
          <p>This deletes it from your PC{plan.bytes > 0 && <> and frees <b>{fmtBytes(plan.bytes)}</b></>}. You can&rsquo;t undo it.</p>
          <ul>{plan.items.map((x) => <li key={x}><Trash size={16} /><span>{x}</span></li>)}</ul>
        </>
      )}
      <footer>
        <button className="btn tile" onClick={onClose} disabled={busy} data-autofocus>Keep it</button>
        <button className="btn danger" onClick={go} disabled={!plan || busy}><Trash size={18} />{busy ? 'Deleting' : 'Delete'}</button>
      </footer>
    </Sheet>
  );
}
