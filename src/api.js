export async function api(path, opts = {}) {
  const r = await fetch('/api' + path, {
    credentials: 'same-origin',
    headers: opts.body ? { 'Content-Type': 'application/json' } : {},
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/login') window.dispatchEvent(new Event('radiant:signedout'));
  if (!r.ok) throw new Error(data.error || `Request failed (${r.status})`);
  return data;
}
export const fmtBytes = (b) => {
  if (!b && b !== 0) return '–';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return `${b.toFixed(b >= 100 || i === 0 ? 0 : 1)} ${u[i]}`;
};
export const fmtEta = (s) => {
  if (!s || s >= 8640000) return '–';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : m ? `${m}m` : `${s}s`;
};
export const tmdb = (url, size) => (url ? url.replace(/\/t\/p\/w\d+\//, `/t/p/${size}/`) : url);
const tidy = (s) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Finds the library title a torrent belongs to by name, so it can show its poster.
export const matchTitle = (name, library) => {
  const n = ` ${tidy(name)} `;
  return library.filter((m) => n.includes(` ${tidy(m.title)} `) || n.includes(` ${tidy(m.title).replace(/^the /, '')} `)).sort((a, b) => b.title.length - a.title.length)[0] || null;
};
// "Some.Film.2021.2160p.x265-GRP" -> { name: "Some Film", tags: ["4K", "HEVC"] }
const TAGS = [[/2160p|\b4k\b|uhd/i, '4K'], [/1080p/i, '1080p'], [/720p/i, '720p'], [/480p/i, '480p'], [/dolby.?vision|\bDV\b/, 'Dolby Vision'], [/hdr/i, 'HDR'], [/remux/i, 'Remux'], [/atmos/i, 'Atmos'], [/x265|hevc|h.?265/i, 'HEVC'], [/blu.?ray|bdrip/i, 'Blu-ray'], [/web.?(dl|rip)/i, 'Web'], [/flac/i, 'FLAC'], [/\bmp3\b/i, 'MP3'], [/m4b/i, 'M4B'], [/epub/i, 'EPUB'], [/\bpdf\b/i, 'PDF'], [/\b(cam|telesync|hdts)\b/i, 'Cam']];
export const parseRelease = (raw) => ({
  name: (raw.replace(/[._]/g, ' ').replace(/\s+/g, ' ').split(/\b(?:19|20)\d\d\b|\bS\d\d|\b\d{3,4}p\b/i)[0].replace(/[([\s-]+$/, '').trim()) || raw,
  tags: TAGS.filter(([re]) => re.test(raw)).map(([, t]) => t),
});
