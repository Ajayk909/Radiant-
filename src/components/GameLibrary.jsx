import { useMemo, useState } from 'react';
import { ArrowSquareOut, GameController, MagnifyingGlass, Play } from '@phosphor-icons/react';
import { fmtBytes } from '../api.js';
import { useData } from '../lib/data.js';

// Your ROMs, as RomM sees them: covers, systems, and a Play button for anything the browser can emulate.
export default function GameLibrary() {
  const { data, error } = useData('/games/library', { maxAge: 60000 }), { data: links } = useData('/games/links', { maxAge: 600000 });
  const [sys, setSys] = useState('all'), [q, setQ] = useState('');
  const list = useMemo(() => (data?.games || []).filter((g) => (sys === 'all' || g.slug === sys) && g.name.toLowerCase().includes(q.trim().toLowerCase())), [data, sys, q]);
  const romm = links?.romm;
  if (error && !data) return <div className="note err">{error}</div>;
  if (!data) return <div className="roms">{Array.from({ length: 10 }, (_, i) => <div key={i} className="rom bone" />)}</div>;
  if (data.empty) {
    return (
      <div className="empty roms-empty">
        <GameController size={46} weight="duotone" />
        <h3>No ROMs yet</h3>
        <p>Put game files in a folder for their system, such as <code>games\roms\snes</code> or <code>games\roms\gba</code>, then scan in RomM. The README in that folder lists every system.</p>
        {romm && <a className="btn lit" href={romm} target="_blank" rel="noreferrer"><ArrowSquareOut size={17} />Open RomM</a>}
      </div>
    );
  }
  return (
    <div className="gamelib">
      <div className="gamelib-tools">
        <nav className="chips" aria-label="Systems">
          <a href="#/s/games" className={sys === 'all' ? 'on' : ''} onClick={(e) => { e.preventDefault(); setSys('all'); }}>All <small className="chip-n">{data.games.length}</small></a>
          {data.platforms.map((p) => <a key={p.id} href="#/s/games" className={sys === p.slug ? 'on' : ''} aria-current={sys === p.slug || undefined} onClick={(e) => { e.preventDefault(); setSys(p.slug); }}>{p.name} <small className="chip-n">{p.count}</small></a>)}
        </nav>
        <label className="search"><MagnifyingGlass size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your games" aria-label="Search your games" /></label>
        {romm && <a className="btn tile small" href={romm} target="_blank" rel="noreferrer"><ArrowSquareOut size={16} />RomM</a>}
      </div>
      {!list.length ? <div className="empty"><h3>No matches</h3><p>Try another system or fewer letters.</p></div> : (
        <ul className="roms">{list.map((g, i) => (
          <li key={g.id} className="rom" style={{ '--i': Math.min(i, 20) }}>
            <span className="rom-art">{g.cover ? <img src={g.cover} alt="" loading="lazy" /> : <span className="noart"><GameController size={34} weight="duotone" /><b>{g.name}</b></span>}</span>
            <div className="rom-cap"><b title={g.name}>{g.name}</b><small className="soft">{[g.platform, g.year, fmtBytes(g.size)].filter(Boolean).join(' · ')}</small></div>
            {g.playable && romm
              ? <a className="btn lit small rom-play" href={`${romm}/rom/${g.id}/ejs`} target="_blank" rel="noreferrer" aria-label={`Play ${g.name} in the browser`}><Play size={15} weight="fill" />Play in browser</a>
              : romm && <a className="btn tile small rom-play" href={`${romm}/rom/${g.id}`} target="_blank" rel="noreferrer" aria-label={`Open ${g.name} in RomM`}>Details</a>}
          </li>
        ))}</ul>
      )}
    </div>
  );
}
