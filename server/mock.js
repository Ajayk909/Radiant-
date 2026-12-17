// Sample data for previewing Radiant without a live stack (MOCK=1).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const palettes = [
  ['#1d2b64', '#f8cdda'], ['#0f2027', '#2c5364'], ['#42275a', '#734b6d'], ['#141e30', '#243b55'],
  ['#3a1c71', '#ffaf7b'], ['#232526', '#414345'], ['#16222a', '#3a6073'], ['#4b134f', '#c94b4b'],
  ['#0b486b', '#f56217'], ['#1f1c2c', '#928dab'], ['#2c3e50', '#fd746c'], ['#000428', '#004e92'],
];
function art(title, i, w = 500, h = 750) {
  const [a, b] = palettes[i % palettes.length];
  const words = title.toUpperCase().split(' ');
  const lines = words.map((t, k) => `<text x="40" y="${h - 90 - (words.length - 1 - k) * 46}" font-family="Arial" font-weight="800" font-size="40" fill="#fff" opacity=".92">${t}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><radialGradient id="r" cx=".7" cy=".3" r=".6"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><rect width="100%" height="100%" fill="url(#r)"/><circle cx="${w * 0.7}" cy="${h * 0.32}" r="${w * 0.22}" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="2"/>${lines}</svg>`;
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}
const MOVIES = ['Silent Orbit', 'The Last Lantern', 'Neon Tide', 'Paper Kingdoms', 'Midnight Harbor', 'Glass Rivers', 'Northbound', 'Echo Valley', 'Ember Season', 'The Quiet Hour', 'Velvet Static', 'Iron Meadow', 'Low Tide Hotel', 'Signal Fire', 'Atlas Falling', 'Golden Hour'];
const SHOWS = ['Satellite', 'House of Tides', 'The Long Winter', 'Night Shift', 'Brightwater', 'Second Sun', 'Common Ground', 'Fault Lines', 'Little Fires', 'Open Water'];

export const discover = (type, genre) => {
  const list = type === 'tv' ? SHOWS : MOVIES;
  const shift = genre ? String(genre).length % list.length : 0;
  return list.map((_, i) => list[(i + shift) % list.length]).map((t, i) => ({
    id: 1000 + list.indexOf(t), type: type === 'tv' ? 'tv' : 'movie', title: t, year: String(2014 + ((i * 3) % 11)),
    poster: art(t, list.indexOf(t)), backdrop: art(t, list.indexOf(t), 1280, 720), rating: 6.4 + ((i * 7) % 30) / 10,
    overview: 'A quiet story about light, distance and the people who wait for it. Placeholder text for the preview build.',
    status: i % 5 === 0 ? 5 : i % 7 === 0 ? 3 : null,
  }));
};
export const details = (type, id) => {
  const it = discover(type === 'tv' ? 'tv' : 'movies').find((x) => String(x.id) === String(id)) || discover('movies')[0];
  return { ...it, runtime: 118, genres: ['Drama', 'Sci-Fi', 'Mystery'], tagline: 'Some signals are meant to be found.', seasons: type === 'tv' ? 3 : null };
};
export const releases = (q, stream) => {
  const base = q || 'Release';
  const tags = stream === 'music' ? ['FLAC 24bit', 'MP3 320', 'FLAC'] : stream === 'audiobooks' ? ['M4B', 'MP3 64kbps', 'Unabridged M4B'] : stream === 'books' ? ['EPUB', 'PDF', 'AZW3'] : ['2160p WEB-DL HDR', '1080p BluRay x265', '1080p WEB-DL', '720p WEBRip'];
  return Array.from({ length: 9 }, (_, i) => ({
    guid: 'g' + i, indexerId: 1, title: `${base.replace(/\s+/g, '.')}.${tags[i % tags.length].replace(/\s+/g, '.')}-GRP${i}`,
    indexer: ['Nyaa', 'TorrentGalaxy', 'YTS', '1337x'][i % 4], size: (0.4 + i * 1.7) * 1e9,
    seeders: 900 - i * 93, leechers: 40 + i * 7, age: i * 3, protocol: 'torrent', magnetUrl: 'magnet:?xt=urn:btih:' + 'a'.repeat(40),
  }));
};
const gone = new Set();
export const downloads = () => [
  { hash: 'a'.repeat(40), name: 'Silent.Orbit.2023.1080p.WEB-DL', progress: 0.72, state: 'downloading', size: 4.2e9, dlspeed: 6.1e6, upspeed: 2.1e5, eta: 190, category: 'radarr' },
  { hash: 'b'.repeat(40), name: 'Satellite.S01.1080p.WEB-DL', progress: 0.31, state: 'downloading', size: 11.8e9, dlspeed: 3.4e6, upspeed: 1.1e5, eta: 2400, category: 'sonarr' },
  { hash: 'c'.repeat(40), name: 'Neon.Tide.2021.2160p.HDR', progress: 0.12, state: 'stoppedDL', size: 18.5e9, dlspeed: 0, upspeed: 0, eta: 8640000, category: 'radarr' },
  { hash: 'd'.repeat(40), name: 'Golden.Hour.Soundtrack.FLAC', progress: 1, state: 'uploading', size: 0.9e9, dlspeed: 0, upspeed: 4.5e5, eta: 8640000, category: 'music' },
  { hash: 'e'.repeat(40), name: 'The.Last.Lantern.2017.1080p.BluRay.x265', progress: 1, state: 'stalledUP', size: 6.4e9, dlspeed: 0, upspeed: 0, eta: 8640000, category: 'radarr' },
].filter((t) => !gone.has(t.hash));
export const library = (kind) => (kind === 'tv' ? SHOWS : MOVIES).slice(0, 9).map((t, i) => ({ id: 1000 + i, libId: i, type: kind === 'tv' ? 'tv' : 'movie', title: t, year: 2015 + i, poster: art(t, i), backdrop: art(t, i, 1280, 720), have: i % 4 ? 1 : 0, total: 1, size: i % 4 ? (2 + i * 1.3) * 1e9 : 0, added: new Date(Date.now() - i * 864e5).toISOString(), quality: i % 2 ? 'Bluray-2160p' : 'WEBDL-1080p', runtime: 104 + i * 3 }));
export const trending = () => discover('movies').slice(0, 6).flatMap((m, i) => [m, discover('tv')[i]]);
export const files = (q) => (q.type === 'tv'
  ? Array.from({ length: 9 }, (_, i) => ({ file: `media/tv/e${i}.mkv`, size: 1.4e9, season: i < 5 ? 1 : 2, label: `S0${i < 5 ? 1 : 2}E0${(i % 5) + 1} ${['Arrival', 'Low water', 'The signal', 'Night bus', 'Home'][i % 5]}`, quality: 'WEBDL-1080p' }))
  : [{ file: 'media/movies/demo.mkv', size: 6.4e9, label: 'Demo', quality: 'Bluray-2160p', codec: 'x265', audio: 'AAC 5.1', subtitles: 'eng/fre' }]);
export const plan = (q) => ({ title: q.hash ? 'Silent Orbit' : 'The Last Lantern', bytes: 6.4e9, items: ['The movie file in your library (demo.mkv)', 'The download in qBittorrent (Demo.2021.2160p)'] });
export const remove = (b) => { if (b.hash) gone.add(b.hash); return plan(b); };
export const storage = () => ({ total: 200e9, free: 70e9, movies: 42e9, shows: 18e9, audio: 3.1e9 });
let lim = { down: 0, up: 2097152, active: 3, seed: true };
let big = true;
export const remux = (on) => { if (on !== undefined) big = on; return { allowed: big }; };
export const limits = (b) => { if (b) lim = { ...lim, ...b }; return lim; };
export const shelf = (kind) => [['Night Drive', 'Coastal Lines', 5], ['Paper Moons', 'Ada Verne', 4], ['Slow Weather', 'The Harbour Trio', 6]].map(([title, artist, n], a) => ({
  id: `${kind}${a}`, kind, title, artist, year: 2019 + a, cover: art(title, a * 2 + 6, 500, 500), added: Date.now() - a * 1e8,
  tracks: Array.from({ length: n }, (_, i) => ({ file: `torrents/${kind}/${a}/${i}.wav`, title: ['Open road', 'Glass', 'Afterglow', 'Tides', 'Low sun', 'Homeward'][i], artist, duration: 24, size: 4e6 })),
}));
// A short made-up track with a steady beat (120 a minute), to try the player with.
export async function stream(req, res) {
  const file = path.join(os.tmpdir(), 'radiant-demo.wav');
  if (!fs.existsSync(file)) {
    const rate = 22050, n = rate * 24, d = Buffer.alloc(44 + n * 2), tau = Math.PI * 2, notes = [220, 261.6, 329.6, 392];
    d.write('RIFF', 0); d.writeUInt32LE(36 + n * 2, 4); d.write('WAVEfmt ', 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(rate, 24); d.writeUInt32LE(rate * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write('data', 36); d.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) {
      const t = i / rate, b = t % 0.5, e = t % 0.25, f = notes[Math.floor(t * 4) % 4];
      const v = 0.6 * Math.sin(tau * (48 * b + 6 * (1 - Math.exp(-b * 26)))) * Math.exp(-b * 9) + 0.16 * Math.sin(tau * f * t) * Math.exp(-e * 8) + 0.05 * (Math.random() * 2 - 1) * Math.exp(-((t + 0.25) % 0.5) * 40);
      d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 30000), 44 + i * 2);
    }
    fs.writeFileSync(file, d);
  }
  res.sendFile(file);
}
export const services = (list) => list.map((s, i) => ({ id: s.id, name: s.name, role: s.role, port: s.port, path: s.path, up: i !== 7, ms: 8 + i * 5 }));

export const disk = () => ({ free: 26.4e9, pending: 31.5e9 });
export const update = () => ({ version: '2.0.0', repo: 'demo/radiant', auto: false, phase: 'idle', error: null, checkedAt: Date.now(), latest: '2.0.1', notes: ['New reading mode', 'Faster posters'], available: true });
