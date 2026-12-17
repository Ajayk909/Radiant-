import { useEffect, useState } from 'react';
import { WarningCircle } from '@phosphor-icons/react';
import Lottie from './Lottie.jsx';
export default function Toast({ t }) {
  const [shown, setShown] = useState(t); // the last message stays a moment longer, to fade out
  useEffect(() => { if (t) { setShown(t); return undefined; } const id = setTimeout(() => setShown(null), 260); return () => clearTimeout(id); }, [t]);
  const x = t || shown;
  return (
    <div aria-live="polite">{x && (
      <div key={x.id} className={`toast glass ${x.kind} ${t ? '' : 'bye'}`}>
        {x.kind === 'ok' ? <Lottie name="success" size={36} loop={false} /> : <WarningCircle size={24} weight="fill" />}<span>{x.msg}</span>
      </div>)}</div>
  );
}
