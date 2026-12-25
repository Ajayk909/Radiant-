import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowsLeftRight, CaretLeft, CaretRight, ListBullets, MagnifyingGlassMinus, MagnifyingGlassPlus, TextAa, X } from '@phosphor-icons/react';
import { useDialog } from './Sheet.jsx';
import { readerPrefs, readingOf, saveReading, setReaderPrefs } from '../lib/reading.js';

// Radiant's reader: EPUB (reflowing text you can resize), PDF (pages) and CBZ comics (pages, right-to-left for manga).
// Full screen. Tap the left or right edge, swipe, or use the arrow keys to turn pages; tap the middle for the controls.
const THEMES = { light: { bg: '#fbf8f2', fg: '#1d1a16' }, sepia: { bg: '#f3e7cf', fg: '#3b2f22' }, dark: { bg: '#121014', fg: '#e8e2ea' } };
const fileUrl = (b) => `/api/books/file?file=${encodeURIComponent(b.file)}`;

export default function Reader({ book, onClose }) {
  const box = useDialog(onClose);
  const [prefs, setPrefsState] = useState(readerPrefs), [bar, setBar] = useState(true), [menu, setMenu] = useState(null);
  const [where, setWhere] = useState({ label: '', pct: readingOf(book.file)?.pct || 0 }), [toc, setToc] = useState([]), [err, setErr] = useState(null);
  const api = useRef({}); // next(), prev(), go(target) from the open engine
  const setPrefs = (p) => { setReaderPrefs(p); setPrefsState((o) => ({ ...o, ...p })); };
  const theme = THEMES[prefs.theme] || THEMES.dark;

  // Hide the bars a moment after opening; any tap in the middle brings them back
  useEffect(() => { const t = setTimeout(() => setBar(false), 2500); return () => clearTimeout(t); }, []);
  const tapZone = useCallback((x, w) => {
    const side = x < w * 0.3 ? -1 : x > w * 0.7 ? 1 : 0, rtl = book.kind === 'comic' && prefs.rtl;
    if (!side) { setBar((b) => !b); setMenu(null); return; }
    const dir = rtl ? -side : side;
    if (dir > 0) api.current.next?.(); else api.current.prev?.();
  }, [book.kind, prefs.rtl]);

  useEffect(() => {
    const k = (e) => {
      const rtl = book.kind === 'comic' && prefs.rtl;
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); rtl ? api.current.prev?.() : api.current.next?.(); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); rtl ? api.current.next?.() : api.current.prev?.(); }
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [book.kind, prefs.rtl]);

  const Engine = book.kind === 'epub' ? Epub : book.kind === 'pdf' ? Pdf : Comic;
  return (
    <div className={`reader ${bar ? 'show' : ''}`} style={{ '--rbg': theme.bg, '--rfg': theme.fg }} role="dialog" aria-modal="true" aria-label={`Reading ${book.title}`} tabIndex={-1} ref={box}>
      {err ? (
        <div className="reader-err"><h3>This book won&rsquo;t open here</h3><p>{err}</p><button className="btn frost" onClick={onClose}>Close</button></div>
      ) : (
        <Engine book={book} prefs={prefs} theme={theme} api={api} onTap={tapZone} onPlace={setWhere} onToc={setToc} onError={setErr} />
      )}
      <header className="reader-top">
        <button className="cin-b" onClick={onClose} aria-label="Close"><X size={24} weight="bold" /></button>
        <h2>{book.title}{book.author && <small>{book.author}</small>}</h2>
        {toc.length > 0 && <button className={`cin-b ${menu === 'toc' ? 'on' : ''}`} onClick={() => setMenu(menu === 'toc' ? null : 'toc')} aria-label="Contents"><ListBullets size={22} /></button>}
        <button className={`cin-b ${menu === 'look' ? 'on' : ''}`} onClick={() => setMenu(menu === 'look' ? null : 'look')} aria-label="Reading settings"><TextAa size={22} /></button>
      </header>
      <footer className="reader-bot">
        <button className="cin-b" onClick={() => (book.kind === 'comic' && prefs.rtl ? api.current.next?.() : api.current.prev?.())} aria-label="Previous page"><CaretLeft size={22} weight="bold" /></button>
        <div className="reader-progress">
          <input type="range" min="0" max="1000" value={Math.round(where.pct * 1000)} aria-label="Where in the book"
            onChange={(e) => api.current.go?.(Number(e.target.value) / 1000)} style={{ '--p': `${where.pct * 100}%`, direction: book.kind === 'comic' && prefs.rtl ? 'rtl' : 'ltr' }} />
          <small>{where.label || `${Math.round(where.pct * 100)}%`}</small>
        </div>
        <button className="cin-b" onClick={() => (book.kind === 'comic' && prefs.rtl ? api.current.prev?.() : api.current.next?.())} aria-label="Next page"><CaretRight size={22} weight="bold" /></button>
      </footer>
      {menu === 'toc' && (
        <div className="cin-menu reader-menu" role="menu" aria-label="Contents">
          <b>Contents</b>
          {toc.map((t, i) => <button key={i} style={{ paddingLeft: 12 + t.depth * 14 }} onClick={() => { api.current.go?.(t.href); setMenu(null); setBar(false); }}>{t.label}</button>)}
        </div>
      )}
      {menu === 'look' && (
        <div className="cin-menu reader-menu" role="menu" aria-label="Reading settings">
          <b>Page</b>
          <div className="reader-themes">{Object.entries(THEMES).map(([k, t]) => <button key={k} className={prefs.theme === k ? 'on' : ''} style={{ background: t.bg, color: t.fg }} onClick={() => setPrefs({ theme: k })}>{k[0].toUpperCase() + k.slice(1)}</button>)}</div>
          {book.kind === 'epub' && (
            <><b>Text size</b><div className="reader-row"><button onClick={() => setPrefs({ size: Math.max(70, prefs.size - 10) })} aria-label="Smaller text"><MagnifyingGlassMinus size={20} /></button><span>{prefs.size}%</span><button onClick={() => setPrefs({ size: Math.min(200, prefs.size + 10) })} aria-label="Bigger text"><MagnifyingGlassPlus size={20} /></button></div></>
          )}
          {book.kind !== 'epub' && (
            <><b>Fit</b><div className="reader-row">{[['height', 'Whole page'], ['width', 'Fit width']].map(([k, l]) => <button key={k} className={prefs.fit === k ? 'on' : ''} onClick={() => setPrefs({ fit: k })}>{l}</button>)}</div></>
          )}
          {book.kind === 'comic' && (
            <><b>Reading direction</b><div className="reader-row"><button className={prefs.rtl ? 'on' : ''} onClick={() => setPrefs({ rtl: !prefs.rtl })}><ArrowsLeftRight size={18} />{prefs.rtl ? 'Right to left (manga)' : 'Left to right'}</button></div></>
          )}
        </div>
      )}
    </div>
  );
}

// Swipes on a plain element turn pages too
function useSwipe(ref, api, rtl) {
  useEffect(() => {
    const el = ref.current; if (!el) return undefined;
    let x0 = null, y0 = 0;
    const down = (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; };
    const up = (e) => {
      if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) < 50 || Math.abs(dy) > Math.abs(dx)) return;
      const fwd = dx < 0 ? !rtl : rtl; if (fwd) api.current.next?.(); else api.current.prev?.();
    };
    el.addEventListener('touchstart', down, { passive: true }); el.addEventListener('touchend', up, { passive: true });
    return () => { el.removeEventListener('touchstart', down); el.removeEventListener('touchend', up); };
  }, [ref, api, rtl]);
}

// ---- EPUB (epub.js) ----
function Epub({ book, prefs, theme, api, onTap, onPlace, onToc, onError }) {
  const host = useRef(null), rend = useRef(null), tapRef = useRef(onTap);
  tapRef.current = onTap;
  useEffect(() => {
    let alive = true, b = null;
    (async () => {
      try {
        const [{ default: ePub }, buf] = await Promise.all([import('epubjs'), fetch(fileUrl(book), { credentials: 'same-origin' }).then((r) => { if (!r.ok) throw new Error(`The server said ${r.status}.`); return r.arrayBuffer(); })]);
        if (!alive) return;
        b = ePub(buf);
        const r = b.renderTo(host.current, { width: '100%', height: '100%', flow: 'paginated', spread: 'auto', allowScriptedContent: false });
        rend.current = r;
        r.themes.default({ body: { 'line-height': '1.6 !important', padding: '0 6px !important' }, 'a, a:visited': { color: 'inherit !important' } });
        // Taps and keys inside the book's page (it lives in its own frame, so listen there)
        r.hooks.content.register((contents) => {
          const doc = contents.document;
          doc.addEventListener('click', (e) => {
            if (e.target.closest?.('a[href]') || String(doc.getSelection?.() || '')) return; // links and selected text keep working
            const w = host.current?.clientWidth || 1, frame = contents.window.frameElement?.getBoundingClientRect();
            const left = host.current.getBoundingClientRect().left;
            tapRef.current((frame ? frame.left + e.clientX : e.clientX) - left, w);
          });
          doc.addEventListener('keydown', (e) => { if (['ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp', ' '].includes(e.key)) { e.preventDefault(); window.dispatchEvent(new KeyboardEvent('keydown', { key: e.key })); } });
        });
        const saved = readingOf(book.file);
        await r.display(saved?.loc || undefined);
        const nav = await b.loaded.navigation;
        const flat = []; const walk = (xs, d) => xs.forEach((t) => { flat.push({ label: t.label.trim(), href: t.href, depth: d }); if (t.subitems?.length) walk(t.subitems, d + 1); });
        walk(nav.toc || [], 0); onToc(flat);
        let sx = null;
        r.on('touchstart', (e) => { sx = e.changedTouches?.[0]?.screenX ?? null; });
        r.on('touchend', (e) => { const x = e.changedTouches?.[0]?.screenX; if (sx != null && x != null && Math.abs(x - sx) > 50) { if (x < sx) r.next(); else r.prev(); } sx = null; });
        r.on('relocated', (loc) => {
          // Picture-only books (manga, manhwa) have almost no text to measure; there the chapter count tells where you are
          const sections = b.spine?.spineItems?.length || b.spine?.length || 1, idx = loc.start.index ?? 0;
          const byPage = (idx + (loc.start.displayed.page - 1) / Math.max(1, loc.start.displayed.total)) / sections;
          const pct = loc.atEnd ? 1 : b.locations.length() > 40 ? b.locations.percentageFromCfi(loc.start.cfi) : byPage;
          const chap = flat.find((t) => loc.start.href && t.href.split('#')[0].endsWith(loc.start.href.split('#')[0]))?.label;
          onPlace({ pct, label: [chap, `${Math.round(pct * 100)}%`].filter(Boolean).join(' · ') });
          saveReading(book.file, pct, loc.start.cfi);
        });
        api.current = {
          next: () => r.next(), prev: () => r.prev(),
          go: (t) => {
            if (typeof t !== 'number') return r.display(t);
            if (b.locations.length() > 40) return r.display(b.locations.cfiFromPercentage(t));
            const items = b.spine?.spineItems || []; const it = items[Math.min(items.length - 1, Math.floor(t * items.length))]; if (it) r.display(it.href);
          },
        };
        // Percentages need the book measured once; big books take a few seconds, in the background
        b.locations.generate(1200).then(() => { if (alive && r.location) r.emit('relocated', r.location); }).catch(() => {});
      } catch (e) { if (alive) onError(e.message || 'The file could not be read.'); }
    })();
    return () => { alive = false; try { b?.destroy(); } catch { /* already gone */ } };
  }, [book.file]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const r = rend.current; if (!r) return;
    r.themes.override('color', theme.fg); r.themes.override('background', theme.bg); r.themes.fontSize(`${prefs.size}%`);
  }, [theme, prefs.size, rend.current]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="reader-page epub" ref={host} onClick={(e) => { if (e.target === host.current) onTap(e.clientX, host.current.clientWidth); }} />;
}

// ---- PDF (pdf.js) ----
function Pdf({ book, prefs, api, onTap, onPlace, onError }) {
  const wrap = useRef(null), canvas = useRef(null), doc = useRef(null), task = useRef(null);
  const [n, setN] = useState(0), [count, setCount] = useState(0), [zoom, setZoom] = useState(1);
  useSwipe(wrap, api, false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
        const d = await pdfjs.getDocument({ url: fileUrl(book), withCredentials: true, isEvalSupported: false }).promise;
        if (!alive) return;
        doc.current = d; setCount(d.numPages);
        const saved = readingOf(book.file);
        setN(Math.max(1, Math.min(d.numPages, saved?.loc || 1)));
      } catch (e) { if (alive) onError(e.message || 'The PDF could not be read.'); }
    })();
    return () => { alive = false; doc.current?.destroy(); };
  }, [book.file]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    api.current = {
      next: () => setN((x) => Math.min(count, x + 1)), prev: () => setN((x) => Math.max(1, x - 1)),
      go: (t) => typeof t === 'number' && setN(Math.max(1, Math.min(count, Math.round(t * (count - 1)) + 1))),
    };
  }, [count, api]);

  useEffect(() => {
    const d = doc.current; if (!d || !n) return;
    let alive = true;
    (async () => {
      const page = await d.getPage(n);
      if (!alive) return;
      const box = wrap.current.getBoundingClientRect(), base = page.getViewport({ scale: 1 });
      const fit = prefs.fit === 'width' ? box.width / base.width : Math.min(box.width / base.width, box.height / base.height);
      const dpr = Math.min(2, window.devicePixelRatio || 1), vp = page.getViewport({ scale: fit * zoom * dpr });
      const c = canvas.current; c.width = vp.width; c.height = vp.height; c.style.width = `${vp.width / dpr}px`; c.style.height = `${vp.height / dpr}px`;
      task.current?.cancel?.();
      task.current = page.render({ canvasContext: c.getContext('2d'), viewport: vp });
      await task.current.promise.catch(() => {});
      wrap.current.scrollTop = 0;
    })();
    const pct = count > 1 ? (n - 1) / (count - 1) : 1;
    onPlace({ pct, label: `Page ${n} of ${count}` });
    saveReading(book.file, pct, n);
    return () => { alive = false; };
  }, [n, count, prefs.fit, zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`reader-page pdf fit-${prefs.fit}`} ref={wrap} onClick={(e) => onTap(e.clientX - wrap.current.getBoundingClientRect().left, wrap.current.clientWidth)}>
      <canvas ref={canvas} />
      <div className="reader-zoom" onClick={(e) => e.stopPropagation()}>
        <button onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} aria-label="Zoom out"><MagnifyingGlassMinus size={18} /></button>
        <button onClick={() => setZoom((z) => Math.min(4, z + 0.25))} aria-label="Zoom in"><MagnifyingGlassPlus size={18} /></button>
      </div>
    </div>
  );
}

// ---- Comics (CBZ), one picture per page ----
function Comic({ book, prefs, api, onTap, onPlace }) {
  const wrap = useRef(null);
  const [n, setN] = useState(() => Math.max(1, readingOf(book.file)?.loc || 1)), [count, setCount] = useState(book.pages || 0);
  const src = (i) => `/api/books/page?file=${encodeURIComponent(book.file)}&n=${i}`;
  useSwipe(wrap, api, prefs.rtl);

  useEffect(() => {
    api.current = {
      next: () => setN((x) => (count ? Math.min(count, x + 1) : x + 1)), prev: () => setN((x) => Math.max(1, x - 1)),
      go: (t) => typeof t === 'number' && count && setN(Math.max(1, Math.min(count, Math.round(t * (count - 1)) + 1))),
    };
  }, [count, api]);
  useEffect(() => {
    const pct = count > 1 ? (n - 1) / (count - 1) : 0;
    onPlace({ pct, label: count ? `Page ${n} of ${count}` : `Page ${n}` });
    saveReading(book.file, pct, n);
    // The next two pages load while you read this one
    for (const k of [n + 1, n + 2]) if (!count || k <= count) { const im = new Image(); im.src = src(k); }
    if (wrap.current) wrap.current.scrollTop = 0;
  }, [n, count]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`reader-page comic fit-${prefs.fit}`} ref={wrap} onClick={(e) => onTap(e.clientX - wrap.current.getBoundingClientRect().left, wrap.current.clientWidth)}>
      <img key={n} src={src(n)} alt={`Page ${n}`} draggable="false"
        onLoad={async () => { if (!count) { const r = await fetch(src(n), { method: 'HEAD' }).catch(() => null); const p = Number(r?.headers.get('X-Pages')); if (p) setCount(p); } }} />
    </div>
  );
}
