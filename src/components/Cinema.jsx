import { useEffect, useRef, useState } from 'react';
import { X, Monitor } from '@phosphor-icons/react';
import { streamUrl } from '../lib/play.js';
import { useDialog } from './Sheet.jsx';

// Radiant's own video player. Browsers can't decode everything, so it always offers another player.
export default function Cinema({ file, what, onClose, onOther }) {
  const box = useDialog(onClose), v = useRef(null), [bad, setBad] = useState(false), key = `radiant.at:${file.file}`;
  useEffect(() => {
    const el = v.current;
    const save = () => {
      try {
        if (el.currentTime > 30 && el.currentTime < el.duration - 60) localStorage.setItem(key, Math.floor(el.currentTime));
        else if (el.duration && el.currentTime >= el.duration - 60) localStorage.removeItem(key);
      } catch { /* storage off */ }
    };
    const ready = () => { const at = Number(localStorage.getItem(key)); if (at) el.currentTime = at; if (!el.videoWidth) setBad(true); };
    const t = setInterval(() => !el.paused && save(), 5000);
    el.addEventListener('loadedmetadata', ready);
    el.src = streamUrl(file.file); el.play().catch(() => {});
    return () => { save(); clearInterval(t); el.removeEventListener('loadedmetadata', ready); el.removeAttribute('src'); el.load(); };
  }, [key, file.file]);
  useEffect(() => { if (bad) v.current?.pause(); }, [bad]);
  return (
    <div className="cinema" role="dialog" aria-modal="true" aria-label={`Playing ${what.title}`} tabIndex={-1} ref={box}>
      <header><h2>{what.title}</h2><button className="btn frost small" onClick={onOther}><Monitor size={17} />Other player</button><button className="btn frost round" onClick={onClose} aria-label="Close"><X size={20} weight="bold" /></button></header>
      <video ref={v} controls playsInline onError={(e) => e.currentTarget.getAttribute('src') && setBad(true)} hidden={bad} />
      {bad && (
        <div className="cinema-bad">
          <h3>This browser can&rsquo;t play this video</h3>
          <p>It&rsquo;s saved in a format{file.codec ? ` (${file.codec})` : ''} that browsers often can&rsquo;t decode. VLC, mpv and Plex can.</p>
          <button className="btn white" onClick={onOther}>Choose another player</button>
        </div>
      )}
    </div>
  );
}
