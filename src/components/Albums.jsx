import { useState } from 'react';
import { Headphones, MagnifyingGlass, MusicNotes, Play, Queue, Trash } from '@phosphor-icons/react';
import { Shelf } from './Row.jsx';
import { More, useView, ViewSwitch } from './LibKit.jsx';
import { useData } from '../lib/data.js';
import { clock, enqueue, playAlbum, useAudio } from '../lib/audio.js';
import { useApp } from '../App.jsx';
import Sheet from './Sheet.jsx';

export function Cover({ a }) {
  if (a?.cover) return <img src={a.cover} alt="" loading="lazy" draggable="false" />;
  const I = a?.kind === 'audiobooks' ? Headphones : MusicNotes;
  return <span className="nocover"><I size="38%" weight="duotone" /></span>;
}
const count = (n) => `${n} track${n > 1 ? 's' : ''}`;
// What the delete sheet needs for an album or audiobook
export const doomAlbum = (a) => ({ title: a.title, files: a.tracks.map((t) => t.file) });
export function AlbumCard({ a, onOpen, onPlay, onDelete }) {
  return (
    <article className="card album">
      <button className="card-hit" onClick={onOpen || onPlay} aria-label={`${a.title}${a.artist ? ` by ${a.artist}` : ''}`}><span className="art"><Cover a={a} /></span></button>
      {onDelete && <button className="card-bin" onClick={() => onDelete(doomAlbum(a))} aria-label={`Delete ${a.title}`} title="Delete from this PC"><Trash size={16} /></button>}
      <button className="card-play" onClick={onPlay} aria-label={`Play ${a.title}`}><Play size={20} weight="fill" /></button>
      <div className="cap"><b>{a.title}</b><small>{a.artist || count(a.tracks.length)}</small></div>
    </article>
  );
}

// The music or audiobooks already on this PC.
// Shelves for music and audiobooks: newest first, then one shelf per artist (or author) with two or more
function AlbumShelves({ data, kind, setA, setView, view, onDelete }) {
  const recent = data.slice(0, 18), by = new Map();
  for (const x of data) { const k = x.artist || 'Unknown'; if (!by.has(k)) by.set(k, []); by.get(k).push(x); }
  const groups = [...by].filter(([k, xs]) => xs.length >= 2 && k !== 'Unknown').sort((a, b) => b[1].length - a[1].length).slice(0, 12);
  const card = (x) => <AlbumCard key={x.id} a={x} onOpen={() => setA(x)} onPlay={() => playAlbum(x)} onDelete={onDelete} />;
  return (
    <>
      <div className="bar-row"><ViewSwitch view={view} setView={setView} /><span className="soft">{data.length} {kind === 'music' ? 'albums' : 'audiobooks'}</span></div>
      <div className="lib-shelves">
        <Shelf title={<More label="Recently added" n={data.length} onClick={() => setView('grid')} />}>{recent.map(card)}</Shelf>
        {groups.map(([k, xs]) => <Shelf key={k} title={k}>{xs.map(card)}</Shelf>)}
      </div>
    </>
  );
}

export default function Albums({ kind, empty, shelved = false }) {
  const [view, setView] = useView(), [q, setQ] = useState('');
  const { say, remove, guest } = useApp(), onDelete = guest ? undefined : remove, { data, error, loading } = useData(`/audio/${kind}`, { maxAge: 15000, every: 60000 }), [a, setA] = useState(null), file = useAudio((s) => s.queue[s.i]?.file);
  if (loading) return <div className="grid albums">{Array.from({ length: 6 }, (_, i) => <div className="card bone album" key={i}><span className="art" /></div>)}</div>;
  if (error && !data) return <div className="note">{error}</div>;
  if (!data.length) return empty || null;
  return (
    <>
      {shelved && data.length > 8 && view === 'shelves' ? <AlbumShelves data={data} kind={kind} setA={setA} view={view} setView={setView} onDelete={onDelete} /> : (
        <>
          {shelved && data.length > 8 && (
            <div className="bar-row"><ViewSwitch view={view} setView={setView} /><label className="search"><MagnifyingGlass size={17} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={kind === 'music' ? 'Filter albums or artists' : 'Filter books or authors'} aria-label="Filter" /></label></div>
          )}
          <div className="grid albums">{data.filter((x) => !q.trim() || `${x.title} ${x.artist || ''}`.toLowerCase().includes(q.trim().toLowerCase())).map((x) => <AlbumCard key={x.id} a={x} onOpen={() => setA(x)} onPlay={() => playAlbum(x)} onDelete={onDelete} />)}</div>
        </>
      )}
      {a && (
        <Sheet title={a.title} onClose={() => setA(null)} wide className="album-sheet">
          <div className="album-top">
            <span className="album-art"><Cover a={a} /></span>
            <div>
              <p className="soft">{[a.artist, a.year, count(a.tracks.length)].filter(Boolean).join(', ')}</p>
              <div className="actions"><button className="btn lit" data-autofocus onClick={() => { setA(null); playAlbum(a); }}><Play size={18} weight="fill" />Play</button><button className="btn tile" onClick={() => { enqueue(a); say('ok', `${a.title} is in the queue.`); }}><Queue size={18} />Add to queue</button>{onDelete && <button className="btn tile danger-soft" onClick={() => { setA(null); onDelete(doomAlbum(a)); }}><Trash size={18} />Delete</button>}</div>
            </div>
          </div>
          <ol className="files">{a.tracks.map((t, i) => <li key={t.file}><button className={file === t.file ? 'on' : ''} onClick={() => { setA(null); playAlbum(a, i); }}><i>{i + 1}</i><span>{t.title}</span><small>{t.duration ? clock(t.duration) : ''}</small></button></li>)}</ol>
        </Sheet>
      )}
    </>
  );
}
