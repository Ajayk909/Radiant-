import { useState } from 'react';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { useData } from '../lib/data.js';
import { Shelf } from './Row.jsx';
import { Bones } from './Card.jsx';

// Box art: the tall Steam cover, falling back to the wide capsule when a game has no tall one
function Art({ g }) {
  const [src, setSrc] = useState(g.poster), wide = src !== g.poster;
  const img = <img src={src} alt="" loading="lazy" decoding="async" draggable="false" className={wide ? 'fill-wide' : ''} onError={() => (src === g.poster && g.wide ? setSrc(g.wide) : null)} />;
  // A wide picture sits whole in the middle of a tall card, over a blurred copy of itself
  return wide ? <><img src={src} alt="" aria-hidden="true" className="gblur" draggable="false" />{img}</> : img;
}

function GameCard({ g, onFind }) {
  return (
    <article className="card tall gcard">
      <button className="card-hit" onClick={() => onFind(g.name)} aria-label={`Find ${g.name} on your indexers`}>
        <span className="art"><Art g={g} /></span>
        <span className="gcard-find"><MagnifyingGlass size={16} weight="bold" />Find releases</span>
      </button>
      {g.discount > 0 && <span className="gcard-off">−{g.discount}%</span>}
      <div className="cap"><b title={g.name}>{g.name}</b></div>
    </article>
  );
}

// The first top seller, big, then shelves of what's popular, new and on sale. Choosing one searches your indexers for it.
export default function GameShelf({ onFind }) {
  const { data, error, loading } = useData('/games/discover', { maxAge: 30 * 60 * 1000 });
  if (error && !data) return <div className="note">Suggestions are unavailable right now ({error}). Pick a chip above or search by title.</div>;
  if (loading) return <div className="gshelves"><Shelf title="Top sellers"><Bones n={9} /></Shelf></div>;
  const lead = data[0]?.items[0];
  return (
    <div className="gshelves">
      {lead && (
        <section className="gspot" style={{ '--hero': `url("${lead.hero}"), url("${lead.wide || lead.header}")` }}>
          <div className="gspot-copy">
            <small>Number one on Steam this week</small>
            <h2>{lead.name}</h2>
            <button className="btn white" onClick={() => onFind(lead.name)}><MagnifyingGlass size={19} weight="bold" />Find releases</button>
          </div>
        </section>
      )}
      {data.map((s) => (
        <Shelf key={s.key} title={<>{s.title}<small className="soft gshelf-note">{s.note}</small></>}>
          {s.items.filter((g) => g !== lead).map((g) => <GameCard key={g.id} g={g} onFind={onFind} />)}
        </Shelf>
      ))}
    </div>
  );
}
