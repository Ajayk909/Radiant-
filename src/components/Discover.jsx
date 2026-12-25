import { lazy, Suspense, useState } from 'react';
import { BookOpenText, MagnifyingGlass } from '@phosphor-icons/react';
import { useData } from '../lib/data.js';
import { Shelf } from './Row.jsx';
import { Bones } from './Card.jsx';

// Suggestions for music, audiobooks, books and games: charts and what's popular, in shelves.
// Choosing one searches your indexers for it, the same as typing it.
const WhereSheet = lazy(() => import('./WhereSheet.jsx'));
const NOUN = { music: 'albums', audiobooks: 'audiobooks', books: 'books', games: 'games' };

// The picture: the tall one, falling back to a wide one centred over a blurred copy, then the title on colour
function Art({ x }) {
  const [src, setSrc] = useState(x.poster || x.wide), wide = !!x.wide && src === x.wide && x.poster !== x.wide;
  if (!src) return <span className="noart">{x.name}</span>;
  const img = <img src={src} alt="" loading="lazy" decoding="async" draggable="false" className={wide ? 'fill-wide' : ''} onError={() => setSrc(src !== x.wide && x.wide ? x.wide : null)} />;
  return wide ? <><img src={src} alt="" aria-hidden="true" className="gblur" draggable="false" />{img}</> : img;
}

function Pick({ x, square, round, onFind, onWhere }) {
  return (
    <article className={`card ${square ? 'album' : 'tall'} gcard ${round ? 'round' : ''}`}>
      <button className="card-hit" onClick={() => onFind(x.query || x.name)} aria-label={`Find ${x.name}${x.sub ? ` by ${x.sub}` : ''} on your indexers`}>
        <span className="art"><Art x={x} /></span>
        <span className="gcard-find"><MagnifyingGlass size={16} weight="bold" />Find releases</span>
      </button>
      {x.discount > 0 && <span className="gcard-off">−{x.discount}%</span>}
      <div className="cap"><b title={x.name}>{x.name}</b>{x.sub && <small>{x.sub}</small>}</div>
      {onWhere && <button className="where-btn" onClick={() => onWhere(x)}><BookOpenText size={15} weight="bold" />Where to read</button>}
    </article>
  );
}

export default function Discover({ kind, topic, onFind }) {
  const [where, setWhere] = useState(null);
  // Manga, manhwa and light novels (from AniList) can say where they're published officially
  const whereFor = (x) => (kind === 'books' && String(x.id).startsWith('al') ? (y) => setWhere({ id: Number(String(y.id).slice(2)), title: y.name }) : undefined);
  const { data, error, loading } = useData(`/recs/${kind}${topic ? `/${topic}` : ''}`, { maxAge: 30 * 60 * 1000 });
  const square = kind === 'music' || kind === 'audiobooks';
  if (error && !data) return <div className="note">Suggestions are unavailable right now ({error}). Pick a chip above or search by name.</div>;
  if (loading) return <div className="gshelves"><Shelf title="Loading suggestions"><Bones n={9} /></Shelf></div>;
  if (!data?.length) return null;
  const lead = kind === 'games' && !topic ? data[0]?.items[0] : null;
  return (
    <div className="gshelves discover">
      {lead && (
        <section className="gspot" style={{ '--hero': `url("${lead.hero}"), url("${lead.wide}")` }}>
          <div className="gspot-copy">
            <small>{data[0].title}</small>
            <h2>{lead.name}</h2>
            <button className="btn white" onClick={() => onFind(lead.query || lead.name)}><MagnifyingGlass size={19} weight="bold" />Find releases</button>
          </div>
        </section>
      )}
      {data.map((s) => (
        <Shelf key={s.key} title={<>{s.title}{s.note && <small className="soft gshelf-note">{s.note}</small>}</>}>
          {s.items.filter((x) => x !== lead).map((x) => <Pick key={x.id} x={x} square={square || s.round} round={s.round} onFind={onFind} onWhere={whereFor(x)} />)}
        </Shelf>
      ))}
      {where && <Suspense fallback={null}><WhereSheet what={where} onClose={() => setWhere(null)} /></Suspense>}
      <p className="soft discover-src">Suggestions from {{ music: 'Deezer charts', audiobooks: topic ? 'Apple Books' : 'Apple Books charts and Open Library', books: 'Open Library and AniList', games: topic && ['console', 'switch', 'retro'].includes(topic) ? 'Wikipedia, GOG and Steam' : topic === 'gog' ? 'GOG' : 'Steam and SteamSpy' }[kind]}. Nothing downloads until you pick a release. {topic ? '' : `Showing popular ${NOUN[kind]}.`}</p>
    </div>
  );
}
