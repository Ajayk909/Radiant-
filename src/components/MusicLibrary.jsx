import { useState } from 'react';
import { ArrowSquareOut, Check, MusicNotes, Plus, User } from '@phosphor-icons/react';
import { api, fmtBytes } from '../api.js';
import { useApp } from '../App.jsx';
import { stale, useData } from '../lib/data.js';
import { webApp } from '../lib/play.js';

const Pic = ({ src, round, icon: I = MusicNotes }) => (
  <span className={`art ${round ? 'round' : ''}`}>{src ? <img src={src} alt="" loading="lazy" decoding="async" draggable="false" referrerPolicy="no-referrer" /> : <span className="nocover"><I size="38%" weight="duotone" /></span>}</span>
);
const Navidrome = () => <a className="btn tile small" href={webApp(4533)} target="_blank" rel="noreferrer"><ArrowSquareOut size={15} />Open in Navidrome</a>;

// What Lidarr looks after: artists and albums it keeps complete.
export default function MusicLibrary() {
  const { data, error, loading } = useData('/music/library', { maxAge: 30000 }), [show, setShow] = useState('albums');
  if (loading) return <div className="grid albums">{Array.from({ length: 8 }, (_, i) => <div className="card bone album" key={i}><span className="art" /></div>)}</div>;
  if (error && !data) return <div className="note err"><b>Lidarr didn&rsquo;t answer.</b> {error}</div>;
  if (!data.artists.length) return <div className="empty"><h3>Lidarr isn&rsquo;t following anyone yet</h3><p>Use &ldquo;Get it automatically&rdquo; to add an artist or album. Lidarr finds it, downloads it, and keeps it tidy in your music folder.</p><Navidrome /></div>;
  const here = data.albums.filter((a) => a.have > 0).length;
  return (
    <section className="block">
      <div className="bar-row">
        <div className="seg">{[['albums', `Albums ${data.albums.length}`], ['artists', `Artists ${data.artists.length}`]].map(([k, l]) => <button key={k} className={show === k ? 'on' : ''} aria-pressed={show === k} onClick={() => setShow(k)}>{l}</button>)}</div>
        <span className="soft">{here} of {data.albums.length} albums on this PC</span>
        <Navidrome />
      </div>
      {show === 'albums'
        ? <div className="grid albums">{data.albums.map((a) => (
          <article className={`card album ${a.have ? '' : 'dim'}`} key={a.id}>
            <Pic src={a.cover} />
            <div className="cap"><b>{a.title}</b><small>{[a.artist, a.year].filter(Boolean).join(', ')}</small><small className="num">{a.have ? `${a.have} of ${a.total} tracks, ${fmtBytes(a.size)}` : 'Lidarr is looking for it'}</small></div>
          </article>))}</div>
        : <div className="grid albums">{data.artists.map((a) => (
          <article className="card album" key={a.id}>
            <Pic src={a.image} round icon={User} />
            <div className="cap"><b>{a.name}</b><small className="num">{a.albums} album{a.albums === 1 ? '' : 's'}, {a.tracks} tracks</small></div>
          </article>))}</div>}
    </section>
  );
}

// Search MusicBrainz through Lidarr and hand an artist or album over to it.
export function MusicAuto({ query }) {
  const { say } = useApp(), { data, error, loading } = useData(query ? `/music/lookup?q=${encodeURIComponent(query)}` : null, { maxAge: 5 * 60 * 1000 });
  const [done, setDone] = useState({});
  const add = async (kind, x) => {
    setDone((d) => ({ ...d, [x.foreignId]: 'busy' }));
    try {
      const r = await api('/music/add', { method: 'POST', body: { kind, foreignId: x.foreignId } });
      setDone((d) => ({ ...d, [x.foreignId]: 'done' })); stale('/music/library');
      say('ok', r.already ? `Lidarr already follows ${r.name}. It's looking for anything missing.` : `Lidarr will fetch ${r.name} and keep it complete.`);
    } catch (e) { setDone((d) => ({ ...d, [x.foreignId]: null })); say('err', e.message); }
  };
  const Btn = ({ kind, x, owned }) => {
    const st = owned ? 'done' : done[x.foreignId];
    return <button className={`btn small ${st === 'done' ? 'done' : 'lit'}`} disabled={!!st} onClick={() => add(kind, x)}>{st === 'done' ? <><Check size={15} weight="bold" />{owned ? 'Following' : 'Added'}</> : <><Plus size={15} weight="bold" />{st === 'busy' ? 'Adding' : kind === 'artist' ? 'Follow artist' : 'Get album'}</>}</button>;
  };
  if (!query) return <div className="empty"><h3>Let Lidarr do the work</h3><p>Look up an artist or album above. Lidarr searches your indexers, picks a good release, downloads it and files it, and keeps an eye out for new albums from artists you follow.</p></div>;
  if (loading) return <div className="grid albums">{Array.from({ length: 6 }, (_, i) => <div className="card bone album" key={i}><span className="art" /></div>)}</div>;
  if (error && !data) return <div className="note err"><b>Lidarr didn&rsquo;t answer.</b> {error}</div>;
  if (!data.artists.length && !data.albums.length) return <div className="empty"><h3>Nothing by that name</h3><p>Lidarr looks names up on MusicBrainz. Try the artist on their own, without the album.</p></div>;
  return (
    <>
      {data.artists.length > 0 && <section className="block"><h2>Artists</h2><div className="grid albums">{data.artists.map((a) => (
        <article className="card album" key={a.foreignId}><Pic src={a.image} round icon={User} /><div className="cap"><b>{a.name}</b><small>{a.kind || 'Artist'}</small><Btn kind="artist" x={a} owned={a.inLibrary} /></div></article>))}</div></section>}
      {data.albums.length > 0 && <section className="block"><h2>Albums</h2><div className="grid albums">{data.albums.map((a) => (
        <article className="card album" key={a.foreignId}><Pic src={a.cover} /><div className="cap"><b>{a.title}</b><small>{[a.artist, a.year, a.type !== 'Album' && a.type].filter(Boolean).join(', ')}</small><Btn kind="album" x={a} /></div></article>))}</div></section>}
    </>
  );
}
