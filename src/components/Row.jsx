import { useCallback, useEffect, useRef, useState } from 'react';
import { CaretLeft, CaretRight } from '@phosphor-icons/react';
import { useData, useNear } from '../lib/data.js';
import Card, { Bones } from './Card.jsx';

// A shelf that slides sideways, with arrows that appear when there's more.
export function Shelf({ title, href, children, className = '' }) {
  const ref = useRef(null), [edge, setEdge] = useState([true, true]);
  const look = useCallback(() => {
    const e = ref.current; if (!e) return;
    const l = e.scrollLeft < 8, r = e.scrollLeft + e.clientWidth > e.scrollWidth - 8;
    setEdge((o) => (o[0] === l && o[1] === r ? o : [l, r]));
  }, []);
  useEffect(() => { look(); const ro = new ResizeObserver(look); ro.observe(ref.current); return () => ro.disconnect(); }, [look, children]);
  const go = (d) => ref.current.scrollBy({ left: d * ref.current.clientWidth * 0.85, behavior: 'smooth' });
  return (
    <section className={`shelf ${className}`}>
      <h2>{href ? <a href={href}>{title}<CaretRight size={16} weight="bold" /></a> : title}</h2>
      <div className="shelf-box">
        {!edge[0] && <button className="arrow l" onClick={() => go(-1)} aria-label="Back" tabIndex={-1}><CaretLeft size={22} weight="bold" /></button>}
        <div className="track" ref={ref} onScroll={look}>{children}</div>
        {!edge[1] && <button className="arrow r" onClick={() => go(1)} aria-label="More" tabIndex={-1}><CaretRight size={22} weight="bold" /></button>}
      </div>
    </section>
  );
}

// A shelf that fetches its titles when you scroll near it.
export default function Row({ title, path, href, shape = 'tall', ranked = false, anime = false }) {
  const [ref, near] = useNear(), { data, error } = useData(near ? path : null, { maxAge: 5 * 60 * 1000 });
  if (error && !data) return null;
  const items = (data || []).filter((x) => shape === 'tall' || x.backdrop).map((x) => (anime ? { ...x, anime: true } : x));
  if (data && !items.length) return null;
  return (
    <div ref={ref} className={`lazy ${shape}`}>
      <Shelf title={title} href={href} className={ranked ? 'ranked' : ''}>
        {!data ? <Bones shape={shape} n={9} />
          : ranked ? items.slice(0, 10).map((x, i) => <div className="rank" key={x.id}><span aria-hidden="true">{i + 1}</span><Card item={x} /></div>)
          : items.map((x) => <Card key={`${x.type}${x.id}`} item={x} shape={shape} />)}
      </Shelf>
    </div>
  );
}
