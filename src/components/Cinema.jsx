import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowClockwise, ArrowCounterClockwise, ArrowsIn, ArrowsOut, CornersOut, Gauge, LockSimple, LockSimpleOpen, Monitor, Pause, Play, Subtitles, X } from '@phosphor-icons/react';
import { hlsOk, streamUrl } from '../lib/play.js';
import { api } from '../api.js';
import { useDialog } from './Sheet.jsx';

// Radiant's own video player: the whole screen, VLC-style controls that fade away while it plays,
// double-tap to skip, speed, fit or fill, lock, and audio and subtitle tracks (through Jellyfin).
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const SKIP = 10;
// Stream quality (the saved file is never changed). mb: data per hour, roughly, in GB.
const QUALITY = [['auto', 'Auto', null], ['1080', '1080p', 3.7], ['720', '720p', 1.5], ['480', '480p', 0.6], ['360', '360p', 0.3]];
const STEPS = ['1080', '720', '480', '360'];
const size = (gb) => (gb >= 1 ? `${gb.toFixed(1).replace(/\.0$/, '')} GB` : `${Math.max(10, Math.round(gb * 100) * 10)} MB`);
const readQ = () => { try { return localStorage.getItem('radiant.quality') || 'auto'; } catch { return 'auto'; } };
// Auto starts from the connection the phone reports: mobile data or a slow line starts small
const autoStart = () => {
  const c = navigator.connection;
  if (!c) return '720';
  if (c.saveData) return '360';
  const down = c.downlink || 10;
  if (c.type === 'cellular' || /2g|3g/.test(c.effectiveType || '')) return down < 2 ? '360' : '480';
  return down < 2 ? '480' : down < 6 ? '720' : '1080';
};
const clock = (s) => {
  if (!Number.isFinite(s) || s < 0) return '0:00';
  s = Math.floor(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
};

export default function Cinema({ file, what, onClose, onOther, onNext }) {
  const box = useDialog(onClose), v = useRef(null), key = `radiant.at:${file.file}`;
  const [bad, setBad] = useState(false), [playing, setPlaying] = useState(false), [wait, setWait] = useState(true);
  const [t, setT] = useState(0), [dur, setDur] = useState(0), [buf, setBuf] = useState(0);
  const [show, setShow] = useState(true), [locked, setLocked] = useState(false), [fill, setFill] = useState(false), [full, setFull] = useState(false);
  const [menu, setMenu] = useState(null), [speed, setSpeed] = useState(1), [jump, setJump] = useState(null);
  const [tracks, setTracks] = useState(null), [pick, setPick] = useState({}), [scrub, setScrub] = useState(null);
  // Quality: what you chose, and what's playing now (Auto picks and steps down when it keeps buffering)
  const [qPref, setQPref] = useState(readQ), [qNow, setQNow] = useState(() => (readQ() === 'auto' ? autoStart() : readQ())), [qNote, setQNote] = useState(null);
  const stalls = useRef([]);
  const hide = useRef(null), taps = useRef({ at: 0, side: null }), resumeAt = useRef(null), lastFile = useRef(file.file);
  // Intro and credits times (from Jellyfin), and the episode after this one
  const [seg, setSeg] = useState(null), [eps, setEps] = useState(null), [nextOff, setNextOff] = useState(false), [count, setCount] = useState(null);
  useEffect(() => {
    let live = true; setSeg(null); setNextOff(false); setCount(null);
    if (!hlsOk()) api(`/skip?file=${encodeURIComponent(file.file)}`).then((x) => live && setSeg(x)).catch(() => {});
    return () => { live = false; };
  }, [file.file]);
  useEffect(() => {
    let live = true;
    if (what?.type === 'tv' && what?.id) api(`/files?type=tv&id=${what.id}`).then((xs) => live && setEps(xs)).catch(() => {});
    return () => { live = false; };
  }, [what?.type, what?.id]);
  const nextEp = eps ? eps[eps.findIndex((x) => x.file === file.file) + 1] || null : null;

  // Load (or reload, after an audio or subtitle change) the stream
  useEffect(() => {
    const el = v.current;
    let live = true, stuck = null;
    setBad(false); setWait(true);
    const start = (src) => {
      if (!live) return;
      el.src = src; el.playbackRate = speed; el.play().catch(() => setPlaying(false));
      stuck = setTimeout(() => live && !el.videoWidth && setBad(true), 25000);
    };
    if (lastFile.current !== file.file) { lastFile.current = file.file; resumeAt.current = null; }
    if (resumeAt.current == null) { let at = 0; try { at = Number(localStorage.getItem(key)) || 0; } catch { /* storage off */ } resumeAt.current = at; }
    const q = new URLSearchParams({ file: file.file, q: qNow, ...(pick.audio != null ? { audio: pick.audio } : {}), ...(pick.sub != null ? { sub: pick.sub } : {}) });
    if (hlsOk()) api(`/watch?${q}`).then((w) => { if (w.pending && /\.(mkv|avi)$|x265|hevc|h\.?265/i.test(file.file + ' ' + (file.codec || ''))) { if (live) { setWait(false); setBad('pending'); } return; } if (w.skip) setSeg(w.skip); if (w.hls) setTracks({ audio: w.audio || [], subs: w.subs || [], audioOn: w.audioOn, subOn: w.subOn }); start(w.hls || streamUrl(file.file)); }).catch(() => start(streamUrl(file.file)));
    else start(streamUrl(file.file));
    return () => { live = false; clearTimeout(stuck); };
  }, [file.file, pick, qNow]); // eslint-disable-line react-hooks/exhaustive-deps

  // Change quality and carry on from the same moment
  const setQuality = (k) => {
    try { localStorage.setItem('radiant.quality', k); } catch { /* storage off */ }
    setQPref(k); setMenu(null); stalls.current = [];
    const next = k === 'auto' ? autoStart() : k;
    if (next !== qNow) { resumeAt.current = v.current?.currentTime || resumeAt.current; setQNow(next); }
  };
  // Auto: buffering three times in a minute steps the quality down one level
  useEffect(() => {
    const el = v.current;
    if (!el || qPref !== 'auto') return undefined;
    let since = 0;
    const waiting = () => { since = Date.now(); };
    const playing = () => {
      if (!since || Date.now() - since < 1500 || el.currentTime < 3) { since = 0; return; }
      since = 0; const now = Date.now();
      stalls.current = [...stalls.current.filter((x) => now - x < 60000), now];
      const i = STEPS.indexOf(qNow);
      if (stalls.current.length >= 3 && i >= 0 && i < STEPS.length - 1) {
        stalls.current = []; resumeAt.current = el.currentTime; setQNow(STEPS[i + 1]);
        setQNote(`Switched to ${STEPS[i + 1]}p to stop the buffering`); setTimeout(() => setQNote(null), 5000);
      }
    };
    el.addEventListener('waiting', waiting); el.addEventListener('playing', playing);
    return () => { el.removeEventListener('waiting', waiting); el.removeEventListener('playing', playing); };
  }, [qPref, qNow]);
  const canQ = hlsOk();

  // Your place, kept by Radiant too, so it follows you to any device (and shows in Continue watching)
  useEffect(() => {
    api(`/progress?file=${encodeURIComponent(file.file)}`).then((r) => {
      if (!r?.at) return;
      const el = v.current;
      if (el && el.readyState >= 2 && el.currentTime < 5) el.currentTime = r.at; else resumeAt.current = Math.max(resumeAt.current || 0, r.at);
    }).catch(() => {});
  }, [file.file]);
  const lastSent = useRef(0);
  const report = useCallback((force) => {
    const el = v.current;
    if (!el || !el.duration || (!force && Date.now() - lastSent.current < 15000)) return;
    lastSent.current = Date.now();
    api('/progress', { method: 'POST', body: { file: file.file, at: el.currentTime, dur: el.duration, id: what?.id, type: what?.type, title: what?.title, poster: what?.poster, label: file.label || null } }).catch(() => {});
  }, [file.file, file.label, what]);

  // Video events, saving the place every few seconds
  useEffect(() => {
    const el = v.current;
    const save = () => {
      report(el.paused);
      try {
        if (el.currentTime > 30 && el.duration && el.currentTime < el.duration - 60) localStorage.setItem(key, Math.floor(el.currentTime));
        else if (el.duration && el.currentTime >= el.duration - 60) localStorage.removeItem(key);
      } catch { /* storage off */ }
    };
    const on = {
      loadeddata: () => { if (resumeAt.current) { el.currentTime = resumeAt.current; resumeAt.current = 0; } },
      loadedmetadata: () => setDur(el.duration),
      durationchange: () => setDur(el.duration),
      timeupdate: () => { setT(el.currentTime); if (el.buffered.length) setBuf(el.buffered.end(el.buffered.length - 1)); },
      play: () => setPlaying(true), pause: () => { setPlaying(false); save(); },
      waiting: () => setWait(true), playing: () => setWait(false), canplay: () => setWait(false),
      error: () => el.getAttribute('src') && setBad(true),
    };
    for (const [k, f] of Object.entries(on)) el.addEventListener(k, f);
    const timer = setInterval(() => !el.paused && save(), 5000);
    return () => { save(); report(true); clearInterval(timer); for (const [k, f] of Object.entries(on)) el.removeEventListener(k, f); el.removeAttribute('src'); el.load(); };
  }, [key]);

  // Controls fade away after 3 s of playing; any touch brings them back
  const poke = useCallback(() => {
    setShow(true); clearTimeout(hide.current);
    hide.current = setTimeout(() => { if (!v.current?.paused) { setShow(false); setMenu(null); } }, 3000);
  }, []);
  useEffect(() => { poke(); return () => clearTimeout(hide.current); }, [playing, poke]);

  const toggle = () => { const el = v.current; if (el.paused) el.play().catch(() => {}); else el.pause(); poke(); };
  const skip = (s) => { const el = v.current; el.currentTime = Math.max(0, Math.min((el.duration || 1e9) - 1, el.currentTime + s)); setJump({ s, id: Date.now() }); };
  const setRate = (r) => { v.current.playbackRate = r; setSpeed(r); setMenu(null); };
  const choose = (p) => { resumeAt.current = v.current.currentTime; setPick((x) => ({ ...x, ...p })); setMenu(null); };
  const fullscreen = async () => {
    const el = box.current, vid = v.current;
    try {
      if (document.fullscreenElement || document.webkitFullscreenElement) { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); setFull(false); return; }
      if (el.requestFullscreen) { await el.requestFullscreen({ navigationUI: 'hide' }); setFull(true); screen.orientation?.lock?.('landscape').catch(() => {}); }
      else if (el.webkitRequestFullscreen) { el.webkitRequestFullscreen(); setFull(true); }
      else vid.webkitEnterFullscreen?.(); // iPhone: the system player, full screen
    } catch { /* not allowed here */ }
  };
  useEffect(() => { const f = () => setFull(!!(document.fullscreenElement || document.webkitFullscreenElement)); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);

  // Tap: show or hide the controls. Double-tap on the left or right: back or forward 10 s.
  const tap = (e) => {
    if (locked) { setShow(true); clearTimeout(hide.current); hide.current = setTimeout(() => setShow(false), 2000); return; }
    if (e.target.closest('button, input, .cin-menu')) return;
    const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, side = x < 0.38 ? -1 : x > 0.62 ? 1 : 0, now = Date.now();
    if (side && taps.current.side === side && now - taps.current.at < 320) { skip(side * SKIP); taps.current = { at: 0, side: null }; poke(); return; }
    taps.current = { at: now, side };
    setTimeout(() => { if (taps.current.at === now) { if (show && !v.current.paused) { setShow(false); setMenu(null); } else poke(); } }, side ? 330 : 0);
  };

  // Keyboard, for computers and TVs
  useEffect(() => {
    const k = (e) => {
      if (e.target.closest?.('input[type=text]')) return;
      const m = { ' ': toggle, k: toggle, ArrowLeft: () => skip(-SKIP), ArrowRight: () => skip(SKIP), j: () => skip(-SKIP), l: () => skip(SKIP), f: fullscreen };
      if (m[e.key]) { e.preventDefault(); m[e.key](); poke(); }
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  });

  // Skip intro / skip credits / next episode
  const intro = seg?.intro, outro = seg?.outro, haveNext = !!(nextEp && onNext && eps?.some((x) => x.file === file.file));
  const inIntro = intro && t >= intro[0] && t < intro[1] - 2;
  const creditsAt = outro ? outro[0] : haveNext && dur > 600 ? dur - 25 : null;
  const inCredits = creditsAt != null && t >= creditsAt && (!outro || t < outro[1] - 1 || haveNext);
  const goNext = useCallback(() => { if (nextEp && onNext) { setCount(null); onNext(nextEp); } }, [nextEp, onNext]);
  useEffect(() => {
    if (!(inCredits && haveNext && !nextOff && playing)) { setCount(null); return undefined; }
    setCount((c) => c ?? 10);
    const id = setInterval(() => setCount((c) => (c == null ? null : c - 1)), 1000);
    return () => clearInterval(id);
  }, [inCredits, haveNext, nextOff, playing]);
  useEffect(() => { if (count === 0) goNext(); }, [count, goNext]);
  // The episode ended before the countdown did: go straight on
  useEffect(() => {
    const el = v.current; if (!el) return undefined;
    const end = () => { if (haveNext && !nextOff) goNext(); };
    el.addEventListener('ended', end); return () => el.removeEventListener('ended', end);
  }, [haveNext, nextOff, goNext]);
  const jumpTo = (x) => { v.current.currentTime = x; poke(); };

  const seekTo = (val) => { v.current.currentTime = val; setScrub(null); poke(); };
  const shown = scrub ?? t, pct = dur ? (shown / dur) * 100 : 0, bpct = dur ? (buf / dur) * 100 : 0;
  const hasTracks = tracks && (tracks.audio.length > 1 || tracks.subs.length > 0);

  return (
    <div className={`cinema cin ${show ? 'show' : ''} ${locked ? 'locked' : ''}`} role="dialog" aria-modal="true" aria-label={`Playing ${what.title}`} tabIndex={-1} ref={box}
      onPointerUp={tap} onPointerMove={(e) => e.pointerType === 'mouse' && !locked && poke()}>
      <video ref={v} playsInline className={fill ? 'fill' : ''} hidden={bad} />

      {bad ? (
        <div className="cinema-bad">
          {bad === 'pending' ? <>
            <h3>Almost ready</h3>
            <p>This just finished downloading and Jellyfin is still adding it. Try again in a minute, or play it in VLC now.</p>
          </> : <>
            <h3>This video won&rsquo;t play here</h3>
            <p>It&rsquo;s saved in a format{file.codec ? ` (${file.codec})` : ''} this browser can&rsquo;t decode. VLC plays it.</p>
          </>}
          <div className="cin-bad-do">{bad === 'pending' && <button className="btn white" onClick={() => setPick((x) => ({ ...x }))}>Try again</button>}<button className={`btn ${bad === 'pending' ? 'frost' : 'white'}`} onClick={onOther}>Choose another player</button><button className="btn frost" onClick={onClose}>Close</button></div>
        </div>
      ) : (
        <>
          {wait && <div className="cin-spin" aria-label="Loading" role="status" />}
          {!locked && !menu && inIntro && <button className="cin-skip" onClick={() => jumpTo(intro[1])}>Skip intro</button>}
          {!locked && !menu && inCredits && !haveNext && outro && <button className="cin-skip" onClick={() => jumpTo(Math.min(outro[1], (dur || outro[1]) - 0.5))}>Skip credits</button>}
          {!locked && !menu && inCredits && haveNext && !nextOff && (
            <div className="cin-next" role="status">
              <small>Next episode{count != null ? ` in ${count}` : ''}</small>
              <b>{nextEp.label || 'Next episode'}</b>
              <div><button className="btn white small" onClick={goNext}><Play size={16} weight="fill" />Play now</button><button className="btn frost small" onClick={() => setNextOff(true)}>Keep watching</button></div>
              {count != null && <i style={{ transform: `scaleX(${count / 10})` }} />}
            </div>
          )}
          {qNote && <div className="cin-qnote" role="status">{qNote}</div>}
          {jump && <div key={jump.id} className={`cin-jump ${jump.s < 0 ? 'l' : 'r'}`}>{jump.s < 0 ? <ArrowCounterClockwise size={30} weight="bold" /> : <ArrowClockwise size={30} weight="bold" />}<b>{Math.abs(jump.s)} s</b></div>}

          {locked ? (
            <button className="cin-unlock" onClick={() => { setLocked(false); poke(); }}><LockSimpleOpen size={22} weight="bold" />Tap to unlock</button>
          ) : (
            <>
              <header className="cin-top">
                <button className="cin-b" onClick={onClose} aria-label="Close"><X size={24} weight="bold" /></button>
                <h2>{what.title}{file.label && file.label !== what.title ? <small>{file.label}</small> : null}</h2>
                {hasTracks && <button className={`cin-b ${menu === 'tracks' ? 'on' : ''}`} onClick={() => setMenu(menu === 'tracks' ? null : 'tracks')} aria-label="Audio and subtitles"><Subtitles size={24} /></button>}
                {canQ && <button className={`cin-b cin-q ${menu === 'quality' ? 'on' : ''}`} onClick={() => setMenu(menu === 'quality' ? null : 'quality')} aria-label={`Quality: ${qPref === 'auto' ? `Auto, ${qNow}p` : `${qNow}p`}`}><b>{qNow}p</b>{qPref === 'auto' && <i>Auto</i>}</button>}
                <button className={`cin-b ${menu === 'speed' ? 'on' : ''}`} onClick={() => setMenu(menu === 'speed' ? null : 'speed')} aria-label="Speed"><Gauge size={24} />{speed !== 1 && <i>{speed}x</i>}</button>
                <button className="cin-b" onClick={onOther} aria-label="Other player"><Monitor size={24} /></button>
              </header>

              <div className="cin-mid">
                <button className="cin-b big" onClick={() => { skip(-SKIP); poke(); }} aria-label="Back 10 seconds"><ArrowCounterClockwise size={34} /><span>10</span></button>
                <button className="cin-b huge" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={44} weight="fill" /> : <Play size={44} weight="fill" />}</button>
                <button className="cin-b big" onClick={() => { skip(SKIP); poke(); }} aria-label="Forward 10 seconds"><ArrowClockwise size={34} /><span>10</span></button>
              </div>

              <footer className="cin-bot">
                <div className="cin-times"><span>{clock(shown)}</span><span>{dur ? `-${clock(dur - shown)}` : ''}</span></div>
                <div className="cin-seek" style={{ '--p': `${pct}%`, '--b': `${bpct}%` }}>
                  <input type="range" min="0" max={dur || 0} step="0.1" value={shown} aria-label="Seek"
                    onChange={(e) => { setScrub(Number(e.target.value)); clearTimeout(hide.current); }}
                    onPointerUp={(e) => seekTo(Number(e.currentTarget.value))} onKeyUp={(e) => seekTo(Number(e.currentTarget.value))} />
                </div>
                <div className="cin-row">
                  <button className="cin-b" onClick={() => { setLocked(true); setShow(false); setMenu(null); }} aria-label="Lock the screen"><LockSimple size={22} /></button>
                  <span className="cin-gap" />
                  <button className="cin-b" onClick={() => { setFill(!fill); poke(); }} aria-label={fill ? 'Fit to screen' : 'Fill the screen'}><CornersOut size={22} /><em>{fill ? 'Fill' : 'Fit'}</em></button>
                  <button className="cin-b" onClick={fullscreen} aria-label="Full screen">{full ? <ArrowsIn size={22} /> : <ArrowsOut size={22} />}</button>
                </div>
              </footer>

              {menu === 'speed' && (
                <div className="cin-menu" role="menu" aria-label="Speed">
                  <b>Speed</b>
                  {SPEEDS.map((r) => <button key={r} role="menuitemradio" aria-checked={speed === r} className={speed === r ? 'on' : ''} onClick={() => setRate(r)}>{r === 1 ? 'Normal' : `${r}x`}</button>)}
                </div>
              )}
              {menu === 'quality' && (
                <div className="cin-menu cin-qmenu" role="menu" aria-label="Quality">
                  <b>Quality</b>
                  {QUALITY.map(([k, l, gb]) => (
                    <button key={k} role="menuitemradio" aria-checked={qPref === k} className={qPref === k ? 'on' : ''} onClick={() => setQuality(k)}>
                      <span>{k === 'auto' ? `Auto (${qNow}p now)` : l}</span>
                      <small>{k === 'auto' ? 'Steps down if it buffers' : dur > 0 ? `about ${size(gb * dur / 3600)} for this` : `about ${gb} GB an hour`}</small>
                    </button>
                  ))}
                  <p>Your saved file stays full quality. Lower uses less data.</p>
                </div>
              )}
              {menu === 'tracks' && tracks && (
                <div className="cin-menu two" role="menu" aria-label="Audio and subtitles">
                  {tracks.audio.length > 1 && (
                    <div><b>Audio</b>{tracks.audio.map((a) => <button key={a.index} className={tracks.audioOn === a.index ? 'on' : ''} onClick={() => choose({ audio: a.index })}>{a.label}</button>)}</div>
                  )}
                  <div><b>Subtitles</b>
                    <button className={tracks.subOn === 'off' ? 'on' : ''} onClick={() => choose({ sub: 'off' })}>Off</button>
                    {tracks.subs.map((s) => <button key={s.index} className={tracks.subOn === s.index ? 'on' : ''} onClick={() => choose({ sub: s.index })}>{s.label}</button>)}
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
