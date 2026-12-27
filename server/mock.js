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
    date: `${2014 + ((i * 3) % 11)}-${String((i % 12) + 1).padStart(2, '0')}-${String(((i * 7) % 27) + 1).padStart(2, '0')}`, genres: [[28, 53], [18, 878], [35, 10749], [27, 9648], [16, 14]][i % 5],
  }));
};
export const details = (type, id) => {
  const it = discover(type === 'tv' ? 'tv' : 'movies').find((x) => String(x.id) === String(id)) || discover('movies')[0];
  return { ...it, runtime: 118, genres: ['Drama', 'Sci-Fi', 'Mystery'], tagline: 'Some signals are meant to be found.', seasons: type === 'tv' ? 3 : null };
};
export const releases = (q, stream, placed) => {
  if (placed) return SHOW_RELEASES.map((t, i) => ({ guid: 'p' + i, indexerId: 1, title: t, indexer: ['Nyaa', 'TorrentGalaxy', 'EZTV', '1337x'][i % 4], size: (/S\d\d\b(?!E)|Batch|Complete|of 1\d\]/i.test(t) ? 18 + i : 0.4 + (i % 5) * 0.3) * 1e9, seeders: 1300 - i * 37, leechers: 20 + i, age: i, protocol: 'torrent', magnetUrl: 'magnet:?xt=urn:btih:' + 'b'.repeat(40) }));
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
const DEMO_GENRES = [['Action', 'Adventure'], ['Drama'], ['Comedy'], ['Science Fiction', 'Action'], ['Drama', 'Romance'], ['Horror', 'Thriller'], ['Animation', 'Comedy'], ['Thriller', 'Crime'], ['Documentary']];
export const library = (kind) => (kind === 'tv' ? SHOWS : MOVIES).slice(0, 9).map((t, i) => ({ id: 1000 + i, libId: i, type: kind === 'tv' ? 'tv' : 'movie', genres: DEMO_GENRES[i % 9], anime: kind === 'tv' && i % 3 === 2, title: t, year: 2015 + i, poster: art(t, i), backdrop: art(t, i, 1280, 720), have: i % 4 ? 1 : 0, total: 1, size: i % 4 ? (2 + i * 1.3) * 1e9 : 0, added: new Date(Date.now() - i * 864e5).toISOString(), quality: i % 2 ? 'Bluray-2160p' : 'WEBDL-1080p', runtime: 104 + i * 3 }));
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

// ---- Indexers (a pretend finder run, so the page can be seen moving) ----
const IXS = [
  ['Nyaa.si', ['anime', 'music'], 91, 620, true], ['YTS', ['movies'], 88, 410, true], ['The Pirate Bay', ['movies', 'music', 'games'], 74, 1310, false],
  ['1337x', ['movies', 'music', 'anime', 'games'], 82, 2240, false], ['LimeTorrents', ['movies', 'music', 'games'], 63, 1890, true], ['Knaben', ['movies', 'music', 'anime', 'games'], 79, 980, true],
  ['SubsPlease', ['anime'], 86, 540, true], ['TorrentDownloads', ['movies', 'games'], 58, 2870, true], ['Anime Tosho', ['anime'], 84, 700, false],
];
const scoresOf = (cats, top) => Object.fromEntries(cats.map((c, i) => [c, Math.max(30, top - i * 7)]));
export const indexers = () => ({
  active: IXS.map(([name, cats, top, ms, auto], i) => ({ id: i + 1, name, definition: name.toLowerCase(), auto, enabled: i !== 7, cats, scores: scoresOf(cats, top), score: top, ms, lastChecked: Date.now() - (i + 1) * 3.6e6, flare: i % 3 === 0, status: i === 7 ? 'off' : i === 4 ? 'failing' : 'ok', lastError: i === 4 ? 'Timed out after 25 seconds' : null, fails: i === 4 ? 1 : 0 })),
  needsAccount: [
    { name: 'Orpheus', privacy: 'private', cats: ['music'], url: 'https://orpheus.network/', about: 'A private music tracker. Invite only, or through its interview.' },
    { name: 'AnimeBytes', privacy: 'private', cats: ['anime', 'music'], url: 'https://animebytes.tv/', about: 'The largest private anime tracker. Opens sign-ups now and then.' },
    { name: 'MetalTracker', privacy: 'semiPrivate', cats: ['music'], url: 'https://en.metal-tracker.com/', about: 'Free account. Metal and rock.' },
    { name: 'TorrentLeech', privacy: 'private', cats: ['movies', 'games', 'music'], url: 'https://www.torrentleech.org/', about: 'General private tracker.' },
  ],
  lastRun: { at: Date.now() - 864e5, seconds: 742, tried: 36, picked: IXS.filter((x) => x[4]).map(([name]) => ({ name })), removed: ['MagnetCat', 'BTETree', 'Postman'], failed: [{ name: 'ExtraTorrent', why: 'Site did not answer' }] },
  nightly: { at: Date.now() - 6 * 3.6e6, report: [] }, running: mockRun.running, ranking: {},
});
const mockRun = { running: false, feed: [], subs: new Set() };
const emitMock = (ev) => { ev = { at: Date.now(), ...ev }; mockRun.feed.push(ev); for (const f of mockRun.subs) f(ev); };
export const feed = () => mockRun.feed;
export const running = () => mockRun.running;
export const subscribe = (f) => { mockRun.subs.add(f); return () => mockRun.subs.delete(f); };
export function findIndexers() {
  if (mockRun.running) return { started: true };
  mockRun.running = true; mockRun.feed = [];
  const names = ['Nyaa.si', 'YTS', 'LimeTorrents', 'Knaben', 'SubsPlease', 'TorrentDownloads', 'MagnetCat', 'BTETree', 'Postman', 'ExtraTorrent', 'AniDex', 'TokyoTosho', 'SkidrowRepack', 'Uindex'];
  const cats = (i) => [['anime', 'music'], ['movies'], ['movies', 'music', 'games'], ['movies', 'music', 'anime', 'games'], ['anime'], ['movies', 'games'], ['movies', 'music'], ['music'], ['movies', 'music', 'anime', 'games'], ['movies', 'games'], ['anime', 'music', 'games'], ['anime', 'music'], ['games'], ['movies', 'music', 'anime', 'games']][i];
  const steps = []; let t = 0; const at = (ms, ev) => steps.push([(t += ms), ev]);
  at(300, { type: 'stage', stage: 'finding', note: "Reading Prowlarr's catalog" });
  at(500, { type: 'stage', stage: 'finding', note: `${names.length} public sites cover your categories`, count: names.length });
  names.forEach((n, i) => at(70, { type: 'item', stage: 'finding', name: n, cats: cats(i), status: 'found' }));
  at(400, { type: 'stage', stage: 'adding', note: 'Adding them to Prowlarr. App sync is paused while they are tried.' });
  names.forEach((n, i) => at(260, i === 9 ? { type: 'item', stage: 'adding', name: n, status: 'fail', note: 'Site did not answer' } : i === 3 ? { type: 'item', stage: 'adding', name: n, status: 'ok', flare: true } : { type: 'item', stage: 'adding', name: n, status: 'ok' }));
  at(400, { type: 'stage', stage: 'testing', note: 'Testing 13 that were accepted' });
  names.forEach((n, i) => i !== 9 && at(180, { type: 'item', stage: 'testing', name: n, status: 'ok' }));
  at(400, { type: 'stage', stage: 'benchmarking', note: 'Searching 18 indexers for well-known titles, 2 times each' });
  names.forEach((n, i) => { if (i === 9) return; at(220, { type: 'item', stage: 'benchmarking', name: n, status: 'running', cats: cats(i) }); });
  names.forEach((n, i) => { if (i === 9) return; const top = [91, 88, 63, 79, 86, 58, 31, 22, 27, 0, 52, 61, 44, 70][i]; at(420, { type: 'item', stage: 'benchmarking', name: n, status: top >= 35 ? 'ok' : 'weak', scores: Object.fromEntries(cats(i).map((c, k) => [c, { score: Math.max(0, top - k * 6), ms: 400 + i * 140 }])), auto: true }); });
  at(500, { type: 'stage', stage: 'choosing', note: 'Keeping the best few per category' });
  ['MagnetCat', 'BTETree', 'Postman', 'SkidrowRepack'].forEach((n) => at(200, { type: 'item', stage: 'choosing', name: n, status: 'removed' }));
  ['Nyaa.si', 'YTS', 'LimeTorrents', 'Knaben', 'SubsPlease', 'TorrentDownloads', 'AniDex', 'TokyoTosho', 'Uindex'].forEach((n) => at(200, { type: 'item', stage: 'choosing', name: n, status: 'picked' }));
  at(500, { type: 'done', note: 'Kept 9, removed 4', result: { picked: [], removed: [] } });
  for (const [ms, ev] of steps) setTimeout(() => { emitMock(ev); if (ev.type === 'done') mockRun.running = false; }, ms);
  return { started: true };
}

// ---- Music library (Lidarr) ----
const ARTISTS = ['Coastal Lines', 'Ada Verne', 'The Harbour Trio', 'Mira Sol', 'Northern Arcade', 'Velvet Static'];
export const musicLibrary = () => ({
  artists: ARTISTS.map((name, i) => ({ id: i + 1, foreignId: 'a' + i, name, overview: 'Placeholder biography for the preview build.', image: art(name, i + 3, 500, 500), albums: 1 + (i % 3), tracks: 8 + i * 3, size: (0.3 + i * 0.4) * 1e9, monitored: true })),
  albums: ['Night Drive', 'Paper Moons', 'Slow Weather', 'Sunline', 'Arcade Hearts', 'Static Bloom', 'Low Light', 'Harbour Songs'].map((title, i) => ({ id: i + 1, foreignId: 'b' + i, title, artist: ARTISTS[i % ARTISTS.length], year: String(2016 + i), cover: art(title, i * 2 + 6, 500, 500), have: i === 5 ? 0 : 10, total: 10, size: i === 5 ? 0 : 3e8, monitored: true })),
});
export const musicLookup = (q) => ({
  artists: ARTISTS.filter((a) => !q || a.toLowerCase().includes(String(q).toLowerCase().slice(0, 3))).slice(0, 4).map((name, i) => ({ foreignId: 'x' + i, name, image: art(name, i + 3, 500, 500), kind: 'Group', inLibrary: i === 0 })),
  albums: ['Sunline', 'Static Bloom', 'Harbour Songs'].map((title, i) => ({ foreignId: 'y' + i, title, artist: ARTISTS[i], year: String(2018 + i), cover: art(title, i * 2 + 7, 500, 500), type: 'Album' })),
});
export const subtitles = (type) => (type === 'tv' ? { kind: 'tv', episodes: 10, missing: 2, profile: 'English' } : { kind: 'movie', have: ['English'], embedded: true, missing: [] });
export const watched = () => ({
  recent: MOVIES.slice(2, 8).map((t, i) => ({ key: String(i), id: 1000 + MOVIES.indexOf(t), type: 'movie', title: t, sub: `${2016 + i}`, when: Date.now() - i * 864e5 / 2, user: 'You', percent: [100, 64, 100, 22, 100, 90][i], art: art(t, MOVIES.indexOf(t)) })),
  top: SHOWS.slice(0, 6).map((t, i) => ({ key: 's' + i, id: 1000 + i, type: 'tv', title: t, plays: 24 - i * 3, sub: `${24 - i * 3} plays`, art: art(t, i) })),
});
export const cleanups = () => [
  { at: Date.now() - 2 * 3.6e6, type: 'QueueItemDeleted', removed: true, name: 'Atlas.Falling.2022.1080p.WEB-DL', reason: 'Stalled for 30 minutes with no progress' },
  { at: Date.now() - 26 * 3.6e6, type: 'DownloadCleaned', removed: true, name: 'Echo.Valley.2019.720p.HDTV', reason: 'Contained only blocked files (.exe)' },
];
export const games = () => [
  { name: 'Skyward Drift (2024) [FitGirl Repack]', size: 21.4e9, added: Date.now() - 864e5, archives: 0, setup: true, programs: 1, scan: { status: 'clean', at: Date.now() - 8e7 } },
  { name: 'Lantern Keep v1.3', size: 3.1e9, added: Date.now() - 3 * 864e5, archives: 4, setup: false, programs: 0, scan: { status: 'queued' } },
];
export const notifications = () => [
  { id: 'n1', at: Date.now() - 1.2e6, kind: 'download', title: 'Game downloaded', message: 'Skyward Drift is done. Microsoft Defender is checking it now.' },
  { id: 'n2', at: Date.now() - 1e6, kind: 'scan', title: 'Game is clean', message: 'Microsoft Defender found nothing in Skyward Drift.' },
  { id: 'n3', at: Date.now() - 8.64e7, kind: 'indexers', title: 'Indexers chosen', message: 'Radiant kept 9 indexers: Nyaa.si, YTS, Knaben and 6 more.' },
  { id: 'n4', at: Date.now() - 2.6e8, kind: 'disk', title: 'Disk nearly full', message: 'Only 14.2 GB left on D:.' },
];

// ---- 2.3: sharing, the episode picker, the game library, disks and music filing ----
const day = 864e5;
export const shareOptions = () => ({ libraries: ['movies', 'tv', 'anime', 'music', 'books'], servers: ['plex', 'jellyfin', 'radiant'] });
export const shareMade = (b = {}) => ({
  id: 'demo', name: String(b.name || 'Priya').slice(0, 40), libraries: b.libraries || ['movies', 'tv'], expires: b.days ? Date.now() + b.days * day : null,
  wizarr: (b.servers || []).some((s) => s !== 'radiant') ? { url: 'http://192.168.1.20:5690/j/K7QX2M' } : null,
  radiant: (b.servers || []).includes('radiant') ? { url: 'http://192.168.1.20:3001/#/join/r9f2c7d1a8' } : null,
});
export const shares = () => [
  { id: 's1', name: 'Priya', libraries: ['movies', 'tv'], expires: Date.now() + 23 * day, expired: false, accounts: [{ name: 'priya.k', server: 'plex' }], radiant: { joined: ['Priya'] }, invite: { status: 'used' } },
  { id: 's2', name: 'Tomás', libraries: ['movies', 'anime'], expires: Date.now() + 6 * day, expired: false, accounts: [], radiant: { joined: [], url: 'http://192.168.1.20:3001/#/join/q4w8e2r6t0' }, invite: { status: 'open', url: 'http://192.168.1.20:5690/j/PL3N7A' } },
  { id: 's3', name: 'Mum and Dad', libraries: ['movies', 'tv', 'music'], expires: null, expired: false, accounts: [{ name: 'Linda', server: 'jellyfin' }, { name: 'Linda', server: 'radiant' }], radiant: { joined: [] }, invite: { status: 'used' } },
];
const EPS = ['The Signal', 'Ashfall', 'A Quiet Engine', 'Glass Harbour', 'Lanterns', 'The Long Road North', 'Undertow', 'Second Light', 'Paper Wings', 'Static', 'The Archive', 'Homecoming'];
export const picks = () => [];
export const pick = () => {
  const ep = (s, n, i, have) => ({ index: i, file: `[Demo] Satellite - ${String((s - 1) * 12 + n).padStart(2, '0')} [1080p].mkv`, size: (1.21 + ((i * 37) % 9) / 20) * 1e9, season: s, episodes: [n], absolute: (s - 1) * 12 + n,
    title: EPS[(n - 1) % EPS.length], image: art(EPS[(n - 1) % EPS.length], i, 400, 225), matched: true, have, extra: false });
  const s1 = Array.from({ length: 12 }, (_, i) => ep(1, i + 1, i, i < 7)), s2 = Array.from({ length: 12 }, (_, i) => ep(2, i + 1, 12 + i, false));
  const extras = ['NCOP1', 'NCED1', 'NCOP2'].map((x, i) => ({ index: 24 + i, file: `[Demo] Satellite - ${x} [1080p].mkv`, size: 9e7, season: null, episodes: [], extra: true, matched: false, have: false }));
  return { id: 'demo', state: 'ready', title: '[Demo] Satellite (Season 1-2) [1080p] [Batch]', series: { title: 'Satellite', id: 7 },
    seasons: [{ key: 's1', label: 'Season 1', files: s1 }, { key: 's2', label: 'Season 2', files: s2 }, { key: 'extras', label: 'Openings, endings and extras', files: extras }] };
};
const ROMS = [['Starfall Racer', 'snes', 'Super Nintendo', 1994], ['Moonlit Kingdom', 'gba', 'Game Boy Advance', 2003], ['Harbor Knights', 'genesis', 'Sega Genesis', 1992], ['Pixel Garden', 'gb', 'Game Boy', 1990],
  ['Comet Chasers', 'n64', 'Nintendo 64', 1998], ['Crystal Depths', 'psx', 'PlayStation', 1999], ['Lantern Run', 'nes', 'NES', 1988], ['Sky Ferry', 'gba', 'Game Boy Advance', 2005], ['Iron Orchard', 'snes', 'Super Nintendo', 1995], ['Tidal Arcade', 'arcade', 'Arcade', 1991]];
export const gameLibrary = () => {
  const games = ROMS.map(([name, slug, platform, year], i) => ({ id: i + 1, name, slug, platform, platformId: slug, year, size: (0.5 + i * 3.1) * 2 ** 20, cover: art(name, i + 3, 264, 352), playable: true, matched: true }));
  const counts = {};
  for (const g of games) counts[g.slug] = counts[g.slug] || { id: g.slug, slug: g.slug, name: g.platform, count: 0 }, counts[g.slug].count++;
  return { platforms: Object.values(counts).sort((a, b) => b.count - a.count), games, empty: false };
};
export const disks = () => ({
  ok: true, free: 412.6e9, collector: new Date(Date.now() - 7 * 60e3).toISOString(),
  disks: [
    { id: 'd1', name: 'Samsung SSD 990 PRO 2TB', device: 'nvme0', protocol: 'NVMe', health: 'good', reason: null, temp: 41, hours: 6120, capacity: 2e12 },
    { id: 'd2', name: 'WDC WD80EFZZ', device: 'sda', protocol: 'ATA', health: 'good', reason: null, temp: 36, hours: 21980, capacity: 8e12 },
  ],
});
export const filed = () => ({ ['d'.repeat(40)]: { state: 'filed', album: 'Ada Verne – Golden Hour (Original Soundtrack)', reason: null } });

// Suggestions in demo mode: made-up titles with drawn covers
const RECS = {
  music: [['Top albums right now', ['Night Drive', 'Paper Moons', 'Slow Weather', 'Glass Hearts', 'Neon Rain', 'Low Tide', 'Copper Sky', 'Static Bloom']], ['Artists everyone is playing', ['Coastal Lines', 'Ada Verne', 'The Harbour Trio', 'Mira Vale', 'North Echo']], ['Hip-hop', ['City Lights', 'Gold Teeth', 'Westbound', 'Paper Trail']], ['K-pop & Asian', ['Starlight', 'Blue Hour', 'Neon Seoul', 'Sugar Rush']]],
  audiobooks: [['Top audiobooks right now', ['The Long Road', 'Quiet Minds', 'Iron Crown', 'Small Wins', 'Deep Water']], ['Fantasy', ['Ember Crown', 'Ash Throne', 'Wyrmsong', 'The Glass Keep']]],
  books: [['Trending this week', ['The Long Road', 'Quiet Minds', 'Iron Crown', 'Small Wins', 'Deep Water', 'Northern Lights']], ['Trending manhwa', ['Solo Leveling', 'Omniscient Reader', 'Tower of God', 'The Beginning After the End', 'Lookism']], ['Trending manga', ['Frieren', 'Chainsaw Man', 'Dandadan', 'Kagurabachi']], ['Fantasy', ['Ember Crown', 'Ash Throne', 'Wyrmsong']]],
  games: [['Most played right now', ['Silent Orbit', 'Iron Valley', 'Neon Drift', 'Paper Kingdoms', 'Echo Run', 'Starfield Farm']], ['Top sellers', ['Glass Rivers', 'Northbound', 'Ember Season']], ['Role-playing', ['Ash Throne', 'The Quiet Hour', 'Wyrmsong']]],
};
export const recs = (kind, topic) => (RECS[kind] || []).map(([title, names], k) => ({
  key: `${kind}${k}`, title: topic ? `${topic[0].toUpperCase()}${topic.slice(1)}: ${title.toLowerCase()}` : title, note: 'Demo suggestions', round: /Artists/.test(title),
  items: names.map((n, i) => ({ id: kind === 'books' && /manhwa|manga/i.test(title) ? `al${1000 + k * 10 + i}` : `${kind}${k}-${i}`, name: n, sub: kind === 'games' ? '' : ['Ada Verne', 'Mira Chen', 'R. K. Sol'][i % 3], poster: art(n, i + k), wide: art(n, i + k, 1280, 720), hero: art(n, i + k, 1280, 720), query: n, discount: kind === 'games' && i === 2 ? 30 : 0 })),
}));
export const suggest = (kind, q) => {
  const all = Object.values(RECS).flatMap((r) => r.flatMap(([, ns]) => ns));
  const hit = [...new Set(all)].filter((n) => n.toLowerCase().includes(String(q).toLowerCase())).slice(0, 6).map((n, i) => ({ name: n, sub: kind === 'games' ? 'PC game' : 'Ada Verne', art: art(n, i, 92, 138), query: n }));
  return kind === 'all' ? { music: hit.slice(0, 2), books: hit.slice(0, 2), games: hit.slice(0, 2) } : hit;
};

// Deleting books and albums in the demo: one looks owned by a download, the rest pretend they went
export const dropFiles = (files = [], title = 'That', dry, whole) => ({ title, bytes: 2.4e8, blocked: false, pack: { name: 'Series Vol. 1-12 (Digital)', total: 12, others: 11, split: true }, items: [whole ? 'The download in qBittorrent (Series Vol. 1-12 (Digital)), with 11 other files in it' : 'This file, from the download in qBittorrent (Series Vol. 1-12 (Digital)). The other 11 stay.'], left: [] });

// Where to read, and the watching list, in the demo
export const where = (q) => ({
  id: 206766, title: q.title || "There's No Such Thing as a Bad Lady", original: 'Sesange Nappeun Yeongaeneun Eopda', status: 'Ongoing', chapters: null, cover: art(q.title || 'Bad Lady', 3), anilist: 'https://anilist.co/manga/206766', english: true,
  free: true, links: [{ site: 'WEBTOON', url: 'https://www.webtoons.com/en/', language: 'English', kind: 'Read', cost: 'free', price: 'Free' }, { site: 'Tappytoon', url: 'https://www.tappytoon.com/', language: 'English', kind: 'Read', cost: 'some', price: 'Some free' }, { site: 'Manta', url: 'https://manta.net/', language: 'English', kind: 'Read', cost: 'paid', price: 'Subscription' }, { site: 'Naver Webtoon', url: 'https://comic.naver.com/', language: 'Korean', kind: 'Read', cost: 'free', price: 'Free' }],
  searches: [{ site: 'WEBTOON', url: 'https://www.webtoons.com/en/search?keyword=x', language: 'Search', kind: 'Search', cost: 'free', price: 'Free' }, { site: 'Tapas', url: 'https://tapas.io/search?q=x', language: 'Search', kind: 'Search', cost: 'wait', price: 'Free with waits' }, { site: 'Libby (OverDrive)', url: 'https://www.overdrive.com/search?q=x', language: 'Library', kind: 'Search', cost: 'free', price: 'Free with a library card' }, { site: 'hoopla', url: 'https://www.hoopladigital.com/search?q=x&type=direct', language: 'Library', kind: 'Search', cost: 'free', price: 'Free with a library card' }],
});
let followed = [];
export const watching = () => followed;
export const watchAdd = (b) => { const w = where(b); if (!followed.some((x) => x.id === w.id)) followed = [{ id: w.id, title: w.title, cover: w.cover, added: Date.now(), english: true, status: 'Ongoing', found: [] }, ...followed]; return followed; };
export const watchDrop = () => { followed = []; return followed; };

// A show with an arc season, as Bleach is on TMDB, and the kinds of names real groups use
export const showInfo = () => ({ name: 'Silent Orbit', names: ['Silent Orbit', 'Shizuka na Kidou'], seasons: [{ n: 0, name: 'Specials', episodes: 3 }, { n: 1, name: 'Season 1', episodes: 24 }, { n: 2, name: 'The Long Night', episodes: 13 }] });
const SHOW_RELEASES = [
  '[SubsPlease] Silent Orbit - Nagai Yoru Hen - 07 (1080p) [AB12CD34].mkv', '[ToonsHub] Silent Orbit The Long Night S01E07 1080p CR WEB-DL AAC2.0 H.264 (Shizuka na Kidou: Nagai Yoru Hen, Dual-Audio, Multi-Subs)',
  'Silent Orbit S02E06 1080p CR WEB-DL DUAL AAC2.0 H 264-VARYG (Silent Orbit: Nagai Yoru Hen, Dual-Audio)', '[Erai-raws] Silent Orbit - 24 [1080p][Multiple Subtitle]',
  'Silent.Orbit.S01.1080p.BluRay.x265-GRP', '[Judas] Shizuka na Kidou (Silent Orbit) - S01E12 [1080p][HEVC x265 10bit][Multi-Subs]', '[Anime Time] Silent Orbit (Season 1) [BD 1080p][Dual Audio][Batch]',
  'Silent Orbit The Long Night S01E05 1080p CR WEB-DL AAC2.0 H.264-VARYG (Nagai Yoru Hen)', '[SubsPlease] Silent Orbit - Nagai Yoru Hen - 06 (1080p) [EF56AB78].mkv',
  'Silent Orbit S01-S02 1080p BluRay Dual Audio x265-Complete', 'Silent Orbit The Movie Starfall 2024 1080p WEB-DL', '[Erai-raws] Silent Orbit - 23 [1080p][English Dub]',
  'Silent Orbit Recap Special OVA 1080p', 'Silent Orbit Academy S01E03 1080p WEB-DL', '[SubsPlease] Silent Orbit - 13 (1080p) [CD90EF12].mkv', 'Silent Orbit S01E01-12 1080p WEB-DL Batch',
];

// Demo lyrics: made-up lines, timed
export const lyrics = () => ({ source: 'Demo', lines: ['Headlights on the empty road', 'Counting signs I used to know', 'Radio hums a quiet tune', 'Somewhere past the silver moon', '', 'Drive on, drive on', 'Till the night is gone', 'Drive on, drive on', 'Morning comes along'].map((line, i) => ({ t: 2 + i * 3, line })) });

// TorBox (demo)
export const torbox = () => ({ connected: true, plan: 'Essential', canSave: true });
export const torboxItem = () => ({ id: 1, name: 'Demo.Movie.2024.1080p.WEB-DL.mkv', size: 4.2e9, ready: true, progress: 1, state: 'cached', files: [{ id: 0, name: 'Demo.Movie.2024.1080p.WEB-DL.mkv', size: 4.2e9, video: true }, { id: 1, name: 'Demo.Movie.srt', size: 9e4, video: false }] });

