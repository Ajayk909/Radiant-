import { useEffect, useRef, useState } from 'react';
import { ArrowClockwise, ArrowCounterClockwise, ArrowsIn, ArrowsOut, CaretDown, CircleNotch, MicrophoneStage, Pause, Play, Queue, Repeat, RepeatOnce, Shuffle, SkipBack, SkipForward, SpeakerHigh, SpeakerX } from '@phosphor-icons/react';
import { api } from '../api.js';
import { clock, jump, mute, next, previous, seek, setMode, setSpeed, setVolume, show, skip, toggle, useAudio } from '../lib/audio.js';
import { setPref, usePrefs } from '../lib/prefs.js';
import { useDialog } from './Sheet.jsx';
import { Cover } from './Albums.jsx';
import Visual, { PINK, VISUALS, palette } from './Visual.jsx';

// Lyrics: timed lines follow the song (tap one to jump there); plain lyrics just scroll
function Lyrics({ t }) {
  const [d, setD] = useState(null), time = useAudio((x) => x.time), box = useRef(null);
  useEffect(() => {
    let live = true; setD(null);
    api(`/lyrics?file=${encodeURIComponent(t.file)}`).then((x) => live && setD(x)).catch((e) => live && setD({ error: e.message }));
    return () => { live = false; };
  }, [t.file]);
  const lines = d?.lines || [];
  let at = -1; for (let n = 0; n < lines.length; n++) { if (lines[n].t <= time + 0.25) at = n; else break; }
  useEffect(() => {
    const el = box.current?.querySelector('.on');
    if (el) box.current.scrollTo({ top: el.offsetTop - box.current.clientHeight / 2 + el.clientHeight / 2, behavior: 'smooth' });
  }, [at]);
  if (!d) return <div className="np-lyrics" ref={box}><p className="np-ly-note">Looking for lyrics…</p></div>;
  if (d.error || d.none) return <div className="np-lyrics" ref={box}><p className="np-ly-note">{d.error || 'No lyrics found for this song.'}<small>Put a .lrc file with the same name next to the song and Radiant uses that.</small></p></div>;
  if (d.instrumental) return <div className="np-lyrics" ref={box}><p className="np-ly-note">Instrumental: no words to sing along to.</p></div>;
  return (
    <div className="np-lyrics" ref={box}>
      {lines.length ? lines.map((l, n) => <button key={n} className={`np-ly ${n === at ? 'on' : n < at ? 'past' : ''}`} onClick={() => seek(l.t)}>{l.line || '♪'}</button>)
        : <p className="np-ly-plain">{d.plain}</p>}
      <small className="np-ly-src">Lyrics: {d.source}</small>
    </div>
  );
}

const FASTER = { 1: 1.25, 1.25: 1.5, 1.5: 2, 2: 0.75, 0.75: 1 };
function Scrub() {
  const time = useAudio((s) => s.time), length = useAudio((s) => s.length), v = length ? time / length : 0;
  return (
    <div className="scrub">
      <span>{clock(time)}</span>
      <input type="range" min="0" max={Math.max(1, length)} step="0.1" value={time} onChange={(e) => seek(Number(e.target.value))} aria-label="Position" aria-valuetext={`${clock(time)} of ${clock(length)}`} style={{ '--v': `${v * 100}%` }} />
      <span>{clock(length)}</span>
    </div>
  );
}
function Volume() {
  const volume = useAudio((x) => x.volume), muted = useAudio((x) => x.muted), v = muted ? 0 : volume;
  return (
    <>
      <button className="key" onClick={mute} aria-label={muted ? 'Unmute' : 'Mute'}>{v ? <SpeakerHigh size={19} /> : <SpeakerX size={19} />}</button>
      <input type="range" min="0" max="1" step="0.01" value={v} onChange={(e) => setVolume(Number(e.target.value))} aria-label="Volume" style={{ '--v': `${v * 100}%` }} />
    </>
  );
}

export default function NowPlaying() {
  const i = useAudio((x) => x.i), queue = useAudio((x) => x.queue), playing = useAudio((x) => x.playing), waiting = useAudio((x) => x.waiting);
  const shuffle = useAudio((x) => x.shuffle), repeat = useAudio((x) => x.repeat), speed = useAudio((x) => x.speed), error = useAudio((x) => x.error);
  const { visual } = usePrefs(), box = useDialog(() => show(false)), stage = useRef(null), t = queue[i];
  const [list, setList] = useState(false), [colors, setColors] = useState(PINK), [words, setWords] = useState(() => { try { return localStorage.getItem('radiant.lyrics') === 'on'; } catch { return false; } });
  const [full, setFull] = useState(!!document.fullscreenElement);
  useEffect(() => { const f = () => setFull(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  const flipWords = () => setWords((v) => { try { localStorage.setItem('radiant.lyrics', v ? 'off' : 'on'); } catch { /* storage off */ } return !v; });
  const flipFull = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else box.current?.requestFullscreen?.().catch(() => {}); };
  useEffect(() => { let live = true; palette(t?.cover).then((c) => live && setColors(c)); return () => { live = false; }; }, [t?.cover]);
  useEffect(() => {
    const k = (e) => { if (e.target.type === 'range') return; if (e.key === 'ArrowRight') skip(10); if (e.key === 'ArrowLeft') skip(-10); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  if (!t) return null;
  const book = t.kind === 'audiobooks', Again = repeat === 'one' ? RepeatOnce : Repeat;
  return (
    <div className="np" role="dialog" aria-modal="true" aria-label="Now playing" tabIndex={-1} ref={box} style={{ '--a': colors[0].join(' '), '--b': colors[1].join(' ') }}>
      <Visual kind={visual} colors={colors} stage={stage} />
      <header>
        <button className="btn frost round" onClick={() => show(false)} aria-label="Shrink the player"><CaretDown size={20} weight="bold" /></button>
        <div className="seg dark" role="group" aria-label="Visual">{VISUALS.map(([k, l]) => <button key={k} className={visual === k ? 'on' : ''} aria-pressed={visual === k} onClick={() => setPref('visual', k)}>{l}</button>)}</div>
        <span className="np-head-r">
          {!book && <button className={`btn frost round ${words ? 'on' : ''}`} onClick={flipWords} aria-label="Lyrics" aria-pressed={words} title="Lyrics"><MicrophoneStage size={20} /></button>}
          {document.fullscreenEnabled && <button className="btn frost round" onClick={flipFull} aria-label={full ? 'Leave full screen' : 'Full screen'} title={full ? 'Leave full screen' : 'Full screen'}>{full ? <ArrowsIn size={20} /> : <ArrowsOut size={20} />}</button>}
          <button className={`btn frost round ${list ? 'on' : ''}`} onClick={() => setList(!list)} aria-label="Queue" aria-expanded={list}><Queue size={20} /></button>
        </span>
      </header>
      <div className={`np-stage ${words && !book ? 'with-words' : ''}`}><button className="np-cover" ref={stage} onClick={toggle} tabIndex={-1} aria-label={playing ? 'Pause' : 'Play'}><Cover a={t} /></button>{words && !book && <Lyrics t={t} />}</div>
      <div className="np-panel">
        <div className="np-t"><h2>{t.title}</h2><p>{[t.artist, t.album].filter(Boolean).join(', ')}</p>{error && <p className="np-err" role="alert">{error}</p>}</div>
        <Scrub />
        <div className="np-keys">
          <button className={`key ${shuffle ? 'on' : ''}`} onClick={() => setMode({ shuffle: !shuffle })} aria-pressed={shuffle} aria-label="Shuffle"><Shuffle size={20} /></button>
          {book && <button className="key" onClick={() => skip(-15)} aria-label="Back 15 seconds" title="Back 15 seconds"><ArrowCounterClockwise size={22} /></button>}
          <button className="key" onClick={previous} aria-label="Previous"><SkipBack size={26} weight="fill" /></button>
          <button className="key main" onClick={toggle} data-autofocus aria-label={playing ? 'Pause' : 'Play'}>{waiting && playing ? <CircleNotch size={30} className="turn" /> : playing ? <Pause size={30} weight="fill" /> : <Play size={30} weight="fill" />}</button>
          <button className="key" onClick={() => next()} aria-label="Next"><SkipForward size={26} weight="fill" /></button>
          {book && <button className="key" onClick={() => skip(30)} aria-label="Forward 30 seconds" title="Forward 30 seconds"><ArrowClockwise size={22} /></button>}
          <button className={`key ${repeat !== 'off' ? 'on' : ''}`} onClick={() => setMode({ repeat: { off: 'all', all: 'one', one: 'off' }[repeat] })} aria-label={`Repeat: ${{ off: 'off', all: 'everything', one: 'this track' }[repeat]}`}><Again size={20} /></button>
        </div>
        <div className="np-foot"><button className="key" onClick={() => setSpeed(FASTER[speed] || 1)} aria-label={`Speed ${speed} times`} title="Speed">{speed}&times;</button><Volume /></div>
      </div>
      {list && <ol className="np-list">{queue.map((x, n) => <li key={`${x.file}${n}`}><button className={n === i ? 'on' : ''} onClick={() => jump(n)}><i>{n + 1}</i><span>{x.title}<small>{x.artist}</small></span><small>{x.duration ? clock(x.duration) : ''}</small></button></li>)}</ol>}
    </div>
  );
}
