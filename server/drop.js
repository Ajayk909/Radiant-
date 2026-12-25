// Deleting books, albums and audiobooks. Radiant only reads the media folder, so the deleting is done by
// the apps that own the files: qBittorrent for downloads, Lidarr for music it filed. Anything neither owns
// is named, so you know to delete it yourself.
import fs from 'node:fs/promises';
import path from 'node:path';
import { AUDIO, VIDEO, fileId, locate, playable, toRel } from './media.js';
import { BOOK } from './books.js';

const fail = (status, msg) => Object.assign(new Error(msg), { status });
const inside = (rel, dir) => rel === dir || rel.startsWith(dir + '/');

export default function drop({ call, qbit, lidarrOn }) {
  async function plan(files) {
    if (!Array.isArray(files) || !files.length || files.length > 500) throw fail(400, 'Bad files.');
    const rels = [...new Set(files.map(String))];
    // each must be a real book or audio file in the media folder
    const sizes = new Map(await Promise.all(rels.map(async (r) => [r, (await fs.stat(await locate(r, [AUDIO, BOOK]))).size])));
    const ids = new Map(await Promise.all(rels.map(async (r) => [r, await fileId(r)])));
    const left = new Set(rels), torrents = [], tracks = [];

    // Downloads: the file sits in the torrent's folder, or is the same file on disk as one of its tracks
    const all = await qbit('/api/v2/torrents/info');
    const want = new Set([...ids.values()].filter(Boolean));
    for (const t of all) {
      const root = toRel(t.content_path);
      let hit = rels.filter((r) => inside(r, root));
      if (!hit.length && want.size && /lidarr|music|audio|book/i.test(`${t.category} ${root}`)) {
        const theirs = new Set((await Promise.all((await playable(root).catch(() => [])).map((f) => fileId(f.file)))).filter(Boolean));
        hit = rels.filter((r) => theirs.has(ids.get(r)));
      }
      if (!hit.length) continue;
      // other books, tracks or videos in the same download go too (covers and text files don't count)
      const n = (await qbit(`/api/v2/torrents/files?hash=${t.hash}`).catch(() => [])).filter((f) => AUDIO.test(f.name || '') || BOOK.test(f.name || '') || VIDEO.test(f.name || '')).length;
      const files = (await qbit(`/api/v2/torrents/files?hash=${t.hash}`).catch(() => [])).map((f, i) => ({ index: f.index ?? i, name: f.name, priority: f.priority }));
      torrents.push({ hash: t.hash, name: t.name, size: t.size, others: Math.max(0, n - hit.length), total: n, files, mine: hit, save: toRel(t.save_path) });
      hit.forEach((r) => left.delete(r));
      // its twin in the library goes with Lidarr below; mark those found by inode as covered too
      for (const r of rels) if (hit.some((h) => ids.get(h) && ids.get(h) === ids.get(r))) left.delete(r);
    }

    // Music Lidarr filed: delete its track files through Lidarr, and stop it fetching the album again
    if (lidarrOn() && rels.some((r) => inside(r, 'media/music'))) {
      const artists = await call('lidarr', '/api/v1/artist').catch(() => []);
      for (const a of artists) {
        const dir = toRel(a.path);
        if (!rels.some((r) => inside(r, dir))) continue;
        for (const f of await call('lidarr', '/api/v1/trackfile', { query: { artistId: a.id } }).catch(() => [])) {
          const r = toRel(f.path);
          if (rels.includes(r)) { tracks.push({ id: f.id, albumId: f.albumId, size: f.size, file: r }); left.delete(r); }
        }
      }
    }

    // Can Radiant delete these files itself? (only the book and audiobook folders are writable, see docker-compose.addons.yml)
    const writable = (await Promise.all(rels.map((r) => locate(r, [AUDIO, BOOK]).then((f) => fs.access(path.dirname(f), fs.constants.W_OK)).then(() => true, () => false)))).every(Boolean);
    return { rels, torrents, tracks, left: [...left], writable, bytes: rels.reduce((a, r) => a + (sizes.get(r) || 0), 0) };
  }

  // A download that holds more than these files: offer just these (when Radiant may delete files) or the whole download
  const packOf = (p) => { const t = p.torrents.find((x) => x.others > 0); return t ? { name: t.name, total: t.total, others: t.others, split: p.writable && !p.tracks.length } : null; };
  const describe = (p, title, whole = true) => {
    const pack = packOf(p);
    const out = {
      title, bytes: p.bytes, blocked: p.left.length === p.rels.length, pack,
      items: [
        p.tracks.length && `${p.tracks.length} track${p.tracks.length > 1 ? 's' : ''} in your Lidarr music library`,
        ...p.torrents.map((t) => `The download in qBittorrent (${t.name})${t.others ? `, with ${t.others} other file${t.others > 1 ? 's' : ''} in it` : ''}`),
      ].filter(Boolean),
      left: p.left.map((r) => `D:\\data\\${r.replace(/\//g, '\\')}`),
    };
    if (!whole && pack?.split) Object.assign(out, { items: [`${p.rels.length === 1 ? 'This file' : `These ${p.rels.length} files`}, from the download in qBittorrent (${pack.name}). The other ${pack.others} stay.`], left: [] });
    return out;
  };

  // Only some files of a download: delete them from disk and tell qBittorrent not to fetch them again
  async function removeSome(p) {
    // First tell qBittorrent to stop using these files (on Windows a file it holds open can't be deleted), then delete them
    const drop = [];
    for (const t of p.torrents) {
      const ids = t.files.filter((f) => t.mine.some((r) => r.endsWith('/' + f.name) || r === `${t.save}/${f.name}`.replace(/^\/+/, ''))).map((f) => f.index);
      if (ids.length) await qbit('/api/v2/torrents/filePrio', { method: 'POST', form: { hash: t.hash, id: ids.join('|'), priority: '0' } }).catch(() => {});
      const keep = t.files.filter((f) => !ids.includes(f.index) && f.priority !== 0 && (AUDIO.test(f.name) || BOOK.test(f.name) || VIDEO.test(f.name)));
      if (!keep.length) drop.push(t.hash); // nothing left in it worth keeping: drop the whole download
    }
    await new Promise((r) => setTimeout(r, 1500));
    for (const r of p.rels) {
      const full = await locate(r, [AUDIO, BOOK]).catch(() => null);
      if (full) await fs.unlink(full).catch((e) => { throw fail(500, `Couldn't delete ${path.posix.basename(r)}: ${e.code === 'EBUSY' || e.code === 'EPERM' ? 'it is still in use. Pause the download in qBittorrent and try again.' : e.message}`); });
    }
    if (drop.length) await qbit('/api/v2/torrents/delete', { method: 'POST', form: { hashes: drop.join('|'), deleteFiles: 'true' } });
  }
  return {
    plan: async (files, title, whole = false) => describe(await plan(files), title, whole),
    async remove(files, title, whole = false) {
      const p = await plan(files);
      if (!whole && packOf(p)?.split) { await removeSome(p); return describe(p, title || path.posix.basename(p.rels[0]), false); }
      if (p.left.length === p.rels.length) throw fail(409, "Radiant can't delete these files: no download or app owns them. Delete them in File Explorer.");
      if (p.tracks.length) {
        const albums = [...new Set(p.tracks.map((t) => t.albumId))];
        await call('lidarr', '/api/v1/album/monitor', { method: 'PUT', body: { albumIds: albums, monitored: false } }).catch(() => {});
        for (const t of p.tracks) await call('lidarr', `/api/v1/trackfile/${t.id}`, { method: 'DELETE' });
      }
      if (p.torrents.length) await qbit('/api/v2/torrents/delete', { method: 'POST', form: { hashes: p.torrents.map((t) => t.hash).join('|'), deleteFiles: 'true' } });
      return describe(p, title || path.posix.basename(p.rels[0]));
    },
  };
}
