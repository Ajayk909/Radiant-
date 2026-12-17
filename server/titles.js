// Titles you own: what can be played, and how to delete one completely.
// A download and its library copy are two names for the same file, so space only comes back when both go.
import { fileId, playable, toRel } from './media.js';

const fail = (status, msg) => Object.assign(new Error(msg), { status });
const pad = (n) => String(n).padStart(2, '0');

export default function titles({ call, qbit }) {
  const torrents = () => qbit('/api/v2/torrents/info');
  const torrent = async (hash) => {
    const [t] = await qbit(`/api/v2/torrents/info?hashes=${hash}`);
    if (!t) throw fail(404, 'That download is already gone.');
    return t;
  };
  const movieBy = async (tmdbId) => (await call('radarr', '/api/v3/movie', { query: { tmdbId } }))[0] || null;
  const seriesBy = async (tmdbId) => {
    const all = await call('sonarr', '/api/v3/series');
    const hit = all.find((s) => s.tmdbId === tmdbId);
    if (hit || !all.length) return hit || null;
    const tvdbId = (await call('seerr', `/api/v1/tv/${tmdbId}`)).externalIds?.tvdbId;
    return all.find((s) => tvdbId && s.tvdbId === tvdbId) || null;
  };
  const episodesOf = async (seriesId) => (await call('sonarr', '/api/v3/episode', { query: { seriesId, includeEpisodeFile: 'true' } })).filter((e) => e.hasFile && e.episodeFile);

  // ---- Playing ----
  async function filesFor({ hash, type, tmdbId }) {
    if (hash) {
      const t = await torrent(hash);
      if (t.progress < 1) throw fail(409, "It hasn't finished downloading yet.");
      return (await playable(toRel(t.content_path))).map((f) => ({ ...f, label: f.name }));
    }
    if (type === 'tv') {
      const s = await seriesBy(tmdbId);
      if (!s) return [];
      return (await episodesOf(s.id)).sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber)
        .map((e) => ({ file: toRel(e.episodeFile.path), size: e.episodeFile.size, season: e.seasonNumber, label: `S${pad(e.seasonNumber)}E${pad(e.episodeNumber)} ${e.title}`, quality: e.episodeFile.quality?.quality?.name }));
    }
    const m = await movieBy(tmdbId);
    if (!m?.movieFile) return [];
    const i = m.movieFile.mediaInfo || {};
    return [{ file: toRel(m.movieFile.path), size: m.movieFile.size, label: m.title, quality: m.movieFile.quality?.quality?.name, codec: i.videoCodec, audio: [i.audioCodec, i.audioChannels].filter(Boolean).join(' '), subtitles: i.subtitles }];
  }

  // ---- Deleting ----
  // First a plan, so the app can show exactly what will go. Deleting makes the same plan again and carries it out.
  // A download belongs to a title when Radarr or Sonarr imported it, or when both names are the same file on disk.
  const idsOf = async (rels) => new Set((await Promise.all(rels.map(fileId))).filter(Boolean));
  const idsIn = async (t) => idsOf((await playable(toRel(t.content_path)).catch(() => [])).map((f) => f.file));
  async function downloadsOf(hashes, paths) {
    const mine = await idsOf(paths.map(toRel));
    const hit = await Promise.all((await torrents()).map(async (t) => hashes.has(t.hash.toLowerCase()) || (mine.size > 0 && [...await idsIn(t)].some((id) => mine.has(id))) ? t : null));
    return hit.filter(Boolean);
  }
  const imports = (h) => h.filter((x) => x.eventType === 'downloadFolderImported' && x.downloadId);
  async function planMovie(m) {
    const ids = new Set(imports(await call('radarr', '/api/v3/history/movie', { query: { movieId: m.id } })).map((x) => x.downloadId.toLowerCase()));
    return { title: m.title, bytes: m.movieFile?.size || 0, movie: m, torrents: await downloadsOf(ids, m.movieFile ? [m.movieFile.path] : []) };
  }
  async function planTorrent(hash) {
    const t = await torrent(hash), id = hash.toUpperCase();
    const plan = { title: t.name, bytes: t.completed, torrents: [t] };
    const sizes = new Set((await qbit(`/api/v2/torrents/files?hash=${hash}`)).map((f) => f.size));
    const history = async (svc) => (await call(svc, '/api/v3/history', { query: { downloadId: id, pageSize: 200 } }).catch(() => ({ records: [] }))).records || [];
    if (t.category === 'radarr') {
      const rec = (await history('radarr')).find((x) => x.movieId);
      let m = rec && await call('radarr', `/api/v3/movie/${rec.movieId}`).catch(() => null);
      if (!m) {
        const mine = await idsIn(t);
        for (const x of await call('radarr', '/api/v3/movie')) if (x.movieFile && sizes.has(x.movieFile.size) && mine.has(await fileId(toRel(x.movieFile.path)))) { m = x; break; }
      }
      // Only when the library copy came from this download, not from a better one that replaced it
      if (m && (!m.movieFile || sizes.has(m.movieFile.size))) { plan.movie = m; plan.title = m.title; }
    } else if (t.category === 'sonarr') {
      const recs = (await history('sonarr')).filter((x) => x.seriesId);
      if (recs.length) {
        const eps = new Set(recs.map((x) => x.episodeId));
        plan.episodes = (await episodesOf(recs[0].seriesId)).filter((e) => eps.has(e.id) && sizes.has(e.episodeFile.size));
      } else {
        const mine = await idsIn(t);
        if (mine.size) for (const s of await call('sonarr', '/api/v3/series')) {
          const eps = []; for (const e of await episodesOf(s.id)) if (sizes.has(e.episodeFile.size) && mine.has(await fileId(toRel(e.episodeFile.path)))) eps.push(e);
          if (eps.length) { plan.episodes = eps; break; }
        }
      }
    }
    return plan;
  }
  async function plan({ hash, type, tmdbId }) {
    if (hash) return planTorrent(hash);
    if (type === 'tv') {
      const s = await seriesBy(tmdbId);
      if (!s) throw fail(404, "That show isn't in your library.");
      const ids = new Set(imports(await call('sonarr', '/api/v3/history/series', { query: { seriesId: s.id } })).map((x) => x.downloadId.toLowerCase()));
      return { title: s.title, bytes: s.statistics?.sizeOnDisk || 0, series: s, torrents: await downloadsOf(ids, (await episodesOf(s.id)).map((e) => e.episodeFile.path)) };
    }
    const m = await movieBy(tmdbId);
    if (!m) throw fail(404, "That movie isn't in your library.");
    return planMovie(m);
  }
  const describe = (p) => ({
    title: p.title, bytes: p.bytes,
    items: [
      p.movie && (p.movie.movieFile ? `The movie file in your library (${p.movie.movieFile.relativePath})` : 'Its place in your library'),
      p.series && `The show and all ${p.series.statistics?.episodeFileCount || 0} episodes in your library`,
      p.episodes?.length && `${p.episodes.length} episode${p.episodes.length > 1 ? 's' : ''} in your library`,
      ...p.torrents.map((t) => `The download in qBittorrent (${t.name})`),
    ].filter(Boolean),
  });
  async function forget(type, tmdbId) { // so Seerr offers the title again instead of calling it available
    const id = (await call('seerr', `/api/v1/${type}/${tmdbId}`).catch(() => null))?.mediaInfo?.id;
    if (id) await call('seerr', `/api/v1/media/${id}`, { method: 'DELETE' }).catch(() => {});
  }
  async function remove(which) {
    const p = await plan(which);
    // The library goes first: if that fails, the download is still there and nothing is half done.
    if (p.movie) { await call('radarr', `/api/v3/movie/${p.movie.id}`, { method: 'DELETE', query: { deleteFiles: 'true', addImportExclusion: 'false' } }); await forget('movie', p.movie.tmdbId); }
    if (p.series) { await call('sonarr', `/api/v3/series/${p.series.id}`, { method: 'DELETE', query: { deleteFiles: 'true', addImportListExclusion: 'false' } }); if (which.tmdbId) await forget('tv', which.tmdbId); }
    if (p.episodes?.length) {
      // Stop Sonarr from fetching them again
      await call('sonarr', '/api/v3/episode/monitor', { method: 'PUT', body: { episodeIds: p.episodes.map((e) => e.id), monitored: false } });
      for (const id of new Set(p.episodes.map((e) => e.episodeFile.id))) await call('sonarr', `/api/v3/episodefile/${id}`, { method: 'DELETE' });
    }
    if (p.torrents.length) await qbit('/api/v2/torrents/delete', { method: 'POST', form: { hashes: p.torrents.map((t) => t.hash).join('|'), deleteFiles: 'true' } });
    return describe(p);
  }
  return { filesFor, plan: async (w) => describe(await plan(w)), remove };
}
