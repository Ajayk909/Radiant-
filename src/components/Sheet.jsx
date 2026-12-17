import { useEffect, useRef } from 'react';
import { X } from '@phosphor-icons/react';

// A panel over the page. Escape closes the top one, Tab stays inside, and focus goes back where it was.
const stack = [];
let last = null; // what had focus on the page before any panel opened
addEventListener('focusin', (e) => { if (!stack.length) last = e.target; });
// The page stays put while a panel is open, and keeps the hidden scrollbar's width so nothing shifts sideways.
function hold() {
  const { body, documentElement: root } = document, on = stack.length > 0;
  if (on === body.classList.contains('locked')) return;
  root.style.setProperty('--sb', on ? `${innerWidth - root.clientWidth}px` : '0px'); body.classList.toggle('locked', on);
}
export function useDialog(onClose) {
  const box = useRef(null), close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const me = {}, back = stack.length ? document.activeElement : last; stack.push(me); hold();
    if (!box.current.contains(document.activeElement)) (box.current.querySelector('[data-autofocus]') || box.current).focus({ preventScroll: true });
    const k = (e) => {
      if (stack.at(-1) !== me) return;
      if (e.key === 'Escape') { e.preventDefault(); close.current(); }
      if (e.key !== 'Tab') return;
      const f = [...box.current.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select,video[controls]')].filter((x) => x.offsetParent !== null), a = document.activeElement;
      if (!f.length) { e.preventDefault(); return; }
      if (e.shiftKey && (a === f[0] || a === box.current)) { e.preventDefault(); f.at(-1).focus(); }
      else if (!e.shiftKey && a === f.at(-1)) { e.preventDefault(); f[0].focus(); }
    };
    addEventListener('keydown', k);
    return () => { stack.splice(stack.indexOf(me), 1); hold(); removeEventListener('keydown', k); setTimeout(() => back?.isConnected && back.focus({ preventScroll: true }), 0); };
  }, []);
  return box;
}
export default function Sheet({ title, onClose, children, className = '', wide }) {
  const box = useDialog(onClose);
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`sheet glass ${wide ? 'wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box}>
        <header><h2>{title}</h2><button className="btn round quiet" onClick={onClose} aria-label="Close"><X size={18} weight="bold" /></button></header>
        {children}
      </div>
    </div>
  );
}
