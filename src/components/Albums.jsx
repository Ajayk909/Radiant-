import { useState } from 'react';
import { Headphones, MusicNotes, Play, Queue } from '@phosphor-icons/react';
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
export function AlbumCard({ a, onOpen, onPlay }) {
  return (
    <article className="card album">
      <button className="card-hit" onClick={onOpen || onPlay} aria-label={`${a.title}${a.artist ? ` by ${a.artist}` : ''}`}><span className="art"><Cover a={a} /></span></button>
      <button className="card-play" onClick={onPlay} aria-label={`Play ${a.title}`}><Play size={20} weight="fill" /></button>
      <div className="cap"><b>{a.title}</b><small>{a.artist || count(a.tracks.length)}</small></div>
    </article>
  );
}

// The music or audiobooks already on this PC.
export default function Albums({ kind, empty }) {
  const { say } = useApp(), { data, error, loading } = useData(`/audio/${kind}`, { maxAge: 15000 }), [a, setA] = useState(null), file = useAudio((s) => s.queue[s.i]?.file);
  if (loading) return <div className="grid albums">{Array.from({ length: 6 }, (_, i) => <div className="card bone album" key={i}><span className="art" /></div>)}</div>;
  if (error && !data) return <div className="note">{error}</div>;
  if (!data.length) return empty || null;
  return (
    <>
      <div className="grid albums">{data.map((x) => <AlbumCard key={x.id} a={x} onOpen={() => setA(x)} onPlay={() => playAlbum(x)} />)}</div>
      {a && (
        <Sheet title={a.title} onClose={() => setA(null)} wide className="album-sheet">
          <div className="album-top">
            <span className="album-art"><Cover a={a} /></span>
            <div>
              <p className="soft">{[a.artist, a.year, count(a.tracks.length)].filter(Boolean).join(', ')}</p>
              <div className="actions"><button className="btn lit" data-autofocus onClick={() => { setA(null); playAlbum(a); }}><Play size={18} weight="fill" />Play</button><button className="btn tile" onClick={() => { enqueue(a); say('ok', `${a.title} is in the queue.`); }}><Queue size={18} />Add to queue</button></div>
            </div>
          </div>
          <ol className="files">{a.tracks.map((t, i) => <li key={t.file}><button className={file === t.file ? 'on' : ''} onClick={() => { setA(null); playAlbum(a, i); }}><i>{i + 1}</i><span>{t.title}</span><small>{t.duration ? clock(t.duration) : ''}</small></button></li>)}</ol>
        </Sheet>
      )}
    </>
  );
}
