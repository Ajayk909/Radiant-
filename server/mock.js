// Sample data for previewing Radiant without a live stack (MOCK=1).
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
export const downloads = () => [
  { hash: 'a'.repeat(40), name: 'Silent.Orbit.2023.1080p.WEB-DL', progress: 0.72, state: 'downloading', size: 4.2e9, dlspeed: 6.1e6, upspeed: 2.1e5, eta: 190, category: 'radarr' },
  { hash: 'b'.repeat(40), name: 'Satellite.S01.1080p.WEB-DL', progress: 0.31, state: 'downloading', size: 11.8e9, dlspeed: 3.4e6, upspeed: 1.1e5, eta: 2400, category: 'sonarr' },
  { hash: 'c'.repeat(40), name: 'Neon.Tide.2021.2160p.HDR', progress: 0.12, state: 'stoppedDL', size: 18.5e9, dlspeed: 0, upspeed: 0, eta: 8640000, category: 'radarr' },
  { hash: 'd'.repeat(40), name: 'Golden.Hour.Soundtrack.FLAC', progress: 1, state: 'uploading', size: 0.9e9, dlspeed: 0, upspeed: 4.5e5, eta: 8640000, category: 'music' },
];
export const library = (kind) => (kind === 'tv' ? SHOWS : MOVIES).slice(0, 8).map((t, i) => ({ id: i, title: t, year: 2015 + i, poster: art(t, i + 3), have: i % 3 ? 1 : 0, total: 1 }));
export const services = (list) => list.map((s, i) => ({ id: s.id, name: s.name, role: s.role, port: s.port, path: s.path, up: i !== 7, ms: 8 + i * 5 }));

export const disk = () => ({ free: 26.4e9, pending: 31.5e9 });
export const update = () => ({ version: '2.0.0', repo: 'demo/radiant', auto: false, phase: 'idle', error: null, checkedAt: Date.now(), latest: '2.0.1', notes: ['New reading mode', 'Faster posters'], available: true });
