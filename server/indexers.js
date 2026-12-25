// Finds, scores and looks after public indexers for Movies, Music, Anime, Games, Books and Manga/manhwa.
// Candidates come only from Prowlarr's own catalog (/indexer/schema): nothing is scraped or made up.
// Indexers Radiant adds carry the tag "radiant-auto". Anything without it was added by hand and is never changed or removed.
import fs from 'node:fs/promises';
import path from 'node:path';

const FILE = path.join(process.env.DATA_DIR || '/data', 'indexers.json');
const AUTO = 'radiant-auto', FLARE = 'flaresolverr';
export const CATEGORIES = {
  movies: { name: 'Movies', search: [2000], queries: ['Inception', 'The Dark Knight', 'Interstellar'] },
  music: { name: 'Music', search: [3000], queries: ['Daft Punk', 'Pink Floyd', 'Taylor Swift'] },
  anime: { name: 'Anime', search: [5070], queries: ['One Piece', 'Attack on Titan', 'Frieren'] },
  games: { name: 'Games', search: [4050, 1000], queries: ['Cyberpunk 2077', 'Elden Ring', 'Minecraft'] },
  books: { name: 'Books', search: [7000], queries: ['Atomic Habits', 'Project Hail Mary', 'Fourth Wing'] },
  manga: { name: 'Manga & manhwa', search: [7000, 7030], queries: ['Solo Leveling', 'One Piece', 'Omniscient Reader'] },
};
const KEEP_PER_CATEGORY = 4, MAX_AUTO = 16, MIN_SCORE = 35, RUNS = 2, SEARCH_TIMEOUT = 25000, PARALLEL = 5;
const ADULT = /hentai|sukebei|xxx|porn|gay-torrents|adult/i;
const CLOUDFLARE = /cloudflare|challenge|captcha|flaresolverr|403|forbidden|ddos|blocked/i;

const flat = (cs) => (cs || []).flatMap((c) => [c.id, ...flat(c.subCategories)]);
const ids = (x) => flat(x.capabilities?.categories);
const isAnimeSite = (x) => /anime|nyaa|tosho|bangumi|shana|subsplease|anisource|anidex|nekobt|nipponsei/i.test(`${x.definitionName} ${x.name}`);
export function coverage(x) {
  const c = ids(x), has = (f) => c.some(f), out = [];
  if (has((i) => i >= 2000 && i < 3000) && !isAnimeOnly(x)) out.push('movies');
  if (has((i) => (i >= 3000 && i < 3030) || (i >= 3040 && i < 4000))) out.push('music');
  if (has((i) => i === 5070) || isAnimeSite(x)) out.push('anime');
  if (has((i) => i === 4050 || (i >= 1000 && i < 2000))) out.push('games');
  if (has((i) => i >= 7000 && i < 8000) && !isAnimeOnly(x)) out.push('books');
  // Manga, manhwa and comics: anime sites with a literature section (Nyaa and friends), or any site with a comics category
  if (has((i) => i === 7030) || (isAnimeSite(x) && has((i) => i >= 7000 && i < 8000))) out.push('manga');
  return out;
}
const isAnimeOnly = (x) => isAnimeSite(x) && !/1337x|kickass|piratebay|limetorrents|torrentdownload|knaben|uindex|magnetissimo|extratorrent|postman|torrentbyte/i.test(x.definitionName || '');
const words = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
const median = (xs) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
const clamp = (x) => Math.max(0, Math.min(1, x));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Prowlarr's validation errors arrive as JSON; people get the one readable sentence
export const clean = (m) => {
  const s = String(m?.message ?? m).replace(/^prowlarr:\s*/i, '');
  let x = s; try { const j = JSON.parse(s); x = (Array.isArray(j) ? j[0] : j)?.errorMessage || (Array.isArray(j) ? j[0] : j)?.message || s; } catch { /* plain text */ }
  if (/all selected indexers being unavailable/i.test(x)) return 'Prowlarr paused it after a failed search';
  return String(x).replace(/,? check the log.*$/i, '').replace(/\s+/g, ' ').trim().slice(0, 140);
};
async function pool(items, n, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}

// One category's score, 0-100. Reliability and speed count most, then result health, then how many results.
export function score(runs) {
  const tries = runs.length, ok = runs.filter((r) => r.ok);
  if (!tries) return null;
  const relevant = ok.flatMap((r) => r.relevant), reliability = ok.length / tries;
  const ms = median(ok.map((r) => r.ms)), speed = ms == null ? 0 : clamp(1 - (ms - 800) / 12000);
  const seeders = median(relevant.map((r) => r.seeders ?? 0)) ?? 0;
  const fresh = relevant.length ? relevant.filter((r) => Date.now() - Date.parse(r.publishDate || 0) < 3 * 365 * 864e5).length / relevant.length : 0;
  const all = ok.reduce((a, r) => a + r.total, 0), match = all ? relevant.length / all : 0;
  const health = 0.5 * clamp(Math.log10(1 + seeders) / 2.3) + 0.3 * match + 0.2 * fresh;
  const count = clamp(relevant.length / tries / 25);
  // A fast site that rarely has the title isn't much use: scale by how many searches found it at all
  const hit = ok.length ? ok.filter((r) => r.relevant.length).length / tries : 0;
  const total = relevant.length ? Math.round(100 * (0.35 * reliability + 0.25 * speed + 0.25 * health + 0.15 * count) * (0.25 + 0.75 * hit)) : 0;
  return { score: total, ms, reliability: +reliability.toFixed(2), hit: +hit.toFixed(2), results: +(relevant.length / Math.max(1, ok.length)).toFixed(1), seeders, errors: tries - ok.length };
}

export default function indexers({ call, notify, log = console.log }) {
  let state = null, running = null, listeners = new Set(), feed = [];
  const load = async () => (state ??= await fs.readFile(FILE, 'utf8').then(JSON.parse).catch(() => ({ auto: {}, hand: {}, ranking: {}, lastRun: null, nightly: null, syncPaused: null })));
  const save = async () => { await fs.mkdir(path.dirname(FILE), { recursive: true }); await fs.writeFile(FILE + '.tmp', JSON.stringify(state)); await fs.rename(FILE + '.tmp', FILE); };
  // Adding or testing an indexer makes Prowlarr visit the site, which can take a while
  const P = (p, o) => call('prowlarr', '/api/v1' + p, { ...o, timeout: /^\/indexer(\/test|\?|$)/.test(p) && o?.method && o.method !== 'GET' ? 75000 : o?.timeout });

  function emit(ev) {
    ev = { at: Date.now(), ...ev };
    feed.push(ev); if (feed.length > 600) feed = feed.slice(-600);
    for (const f of listeners) f(ev);
  }
  async function tagId(label) {
    const t = (await P('/tag')).find((x) => x.label === label);
    return t ? t.id : (await P('/tag', { method: 'POST', body: { label } })).id;
  }

  // Prowlarr pushes every new indexer to Radarr, Sonarr and Lidarr at once. While candidates are tried, that is paused,
  // and put back afterwards (also after a crash: see resumeSync on start-up).
  async function pauseSync() {
    const apps = await P('/applications');
    state.syncPaused = { at: Date.now(), levels: Object.fromEntries(apps.map((a) => [a.id, a.syncLevel])) }; await save();
    for (const a of apps) if (a.syncLevel !== 'disabled') await P(`/applications/${a.id}?forceSave=true`, { method: 'PUT', body: { ...a, syncLevel: 'disabled' } });
  }
  async function resumeSync() {
    if (!state?.syncPaused) return;
    for (const a of await P('/applications')) {
      const lvl = state.syncPaused.levels[a.id];
      if (lvl && a.syncLevel !== lvl) await P(`/applications/${a.id}?forceSave=true`, { method: 'PUT', body: { ...a, syncLevel: lvl } });
    }
    state.syncPaused = null; await save();
    await P('/command', { method: 'POST', body: { name: 'ApplicationIndexerSync' } }).catch(() => {});
  }

  async function search(id, cat, query) {
    const t = Date.now(), q = new URLSearchParams({ query, type: 'search', limit: '100', indexerIds: String(id) });
    for (const c of CATEGORIES[cat].search) q.append('categories', String(c));
    try {
      const res = await Promise.race([P(`/search?${q}`), wait(SEARCH_TIMEOUT).then(() => { throw new Error('No answer in 25 seconds'); })]);
      const want = words(query), rel = res.filter((r) => { const w = new Set(words(r.title)); return want.every((x) => w.has(x)); });
      return { ok: true, ms: Date.now() - t, total: res.length, relevant: rel.map((r) => ({ seeders: r.seeders, publishDate: r.publishDate })) };
    } catch (e) { return { ok: false, ms: Date.now() - t, total: 0, relevant: [], error: clean(e) }; }
  }
  async function bench(ix, cats, runs = RUNS, queries = 3) {
    const out = {};
    for (const cat of cats) {
      const tries = [];
      for (let r = 0; r < runs; r++) for (const q of CATEGORIES[cat].queries.slice(0, queries)) tries.push(await search(ix.id, cat, q));
      out[cat] = { ...score(tries), lastError: tries.findLast((x) => !x.ok)?.error || null };
    }
    return out;
  }

  async function add(def, autoTag, flareTag, why) {
    const body = { ...def, name: def.name, enable: true, appProfileId: 1, priority: 30, tags: [autoTag] };
    let first;
    try { return { ix: await P('/indexer', { method: 'POST', body }), flare: false }; } catch (e) { first = e; }
    // Busy or slow: one more go after a pause
    if (/took too long|Couldn't reach/i.test(first.message)) { await wait(4000); try { return { ix: await P('/indexer', { method: 'POST', body }), flare: false }; } catch (e) { first = e; } }
    {
      const e = first;
      if (!CLOUDFLARE.test(e.message)) throw e;
      emit({ type: 'item', stage: 'adding', name: def.name, status: 'retry', note: `${why}Cloudflare is in the way, trying again through FlareSolverr` });
      return { ix: await P('/indexer', { method: 'POST', body: { ...body, tags: [autoTag, flareTag] } }), flare: true };
    }
  }

  async function find() {
    await load();
    feed = []; const t0 = Date.now();
    const result = { picked: [], removed: [], failed: [] };
    try {
      emit({ type: 'stage', stage: 'finding', note: "Reading Prowlarr's catalog" });
      const [schema, existing] = await Promise.all([P('/indexer/schema'), P('/indexer')]);
      const autoTag = await tagId(AUTO), flareTag = await tagId(FLARE);
      const have = new Set(existing.map((x) => x.definitionName));
      const candidates = schema.filter((s) => s.privacy === 'public' && s.protocol === 'torrent' && !have.has(s.definitionName) && !ADULT.test(`${s.definitionName} ${s.name} ${s.description}`)
        && (/^en/.test(s.language) || /multi|international/i.test(s.description || '')) && coverage(s).length);
      emit({ type: 'stage', stage: 'finding', note: `${candidates.length} public sites cover your categories`, count: candidates.length });
      for (const c of candidates) emit({ type: 'item', stage: 'finding', name: c.name, cats: coverage(c), status: 'found' });

      emit({ type: 'stage', stage: 'adding', note: 'Adding them to Prowlarr. App sync is paused while they are tried.' });
      await pauseSync();
      const added = (await pool(candidates, 4, async (def) => {
        try {
          const { ix, flare } = await add(def, autoTag, flareTag, '');
          emit({ type: 'item', stage: 'adding', name: def.name, status: 'ok', flare });
          return { ix, def, flare };
        } catch (e) {
          const why = clean(e);
          result.failed.push({ name: def.name, why }); emit({ type: 'item', stage: 'adding', name: def.name, status: 'fail', note: why });
          return null;
        }
      })).filter(Boolean);

      emit({ type: 'stage', stage: 'testing', note: `Testing ${added.length} that were accepted` });
      const tested = (await pool(added, 4, async (a) => {
        try { await P('/indexer/test', { method: 'POST', body: a.ix }); emit({ type: 'item', stage: 'testing', name: a.def.name, status: 'ok' }); return a; } catch (e0) {
          let e = e0;
          // Some sites only show Cloudflare's check when searched: route them through FlareSolverr and test again
          if (!a.flare && CLOUDFLARE.test(e.message)) {
            emit({ type: 'item', stage: 'testing', name: a.def.name, status: 'retry', note: 'Cloudflare is in the way, trying again through FlareSolverr' });
            try {
              const ix = await P(`/indexer/${a.ix.id}?forceSave=true`, { method: 'PUT', body: { ...a.ix, tags: [...new Set([...(a.ix.tags || []), flareTag])] } });
              await P('/indexer/test', { method: 'POST', body: ix });
              emit({ type: 'item', stage: 'testing', name: a.def.name, status: 'ok', flare: true });
              return { ...a, ix, flare: true };
            } catch (e2) { e = e2; }
          }
          const why = clean(e);
          result.failed.push({ name: a.def.name, why }); emit({ type: 'item', stage: 'testing', name: a.def.name, status: 'fail', note: why });
          await P(`/indexer/${a.ix.id}`, { method: 'DELETE' }).catch(() => {});
          return null;
        }
      })).filter(Boolean);

      // Indexers added by hand are measured too (searching changes nothing), so the choice can count on them
      const hand = existing.filter((x) => x.enable && !x.tags.includes(autoTag) && x.protocol === 'torrent');
      // Picks from an earlier run compete again, so a re-run can drop one that got worse
      const earlier = existing.filter((x) => x.enable && x.tags.includes(autoTag));
      const field = [...tested.map((a) => ({ id: a.ix.id, name: a.def.name, definition: a.def.definitionName, cats: coverage(a.def), auto: true, flare: a.flare })),
        ...earlier.map((x) => ({ id: x.id, name: x.name, definition: x.definitionName, cats: coverage(x), auto: true, flare: x.tags.includes(flareTag) })),
        ...hand.map((x) => ({ id: x.id, name: x.name, definition: x.definitionName, cats: coverage(x), auto: false, flare: x.tags.includes(flareTag) }))];
      emit({ type: 'stage', stage: 'benchmarking', note: `Searching ${field.length} indexers for well-known titles, ${RUNS} times each` });
      await pool(field, PARALLEL, async (f) => {
        emit({ type: 'item', stage: 'benchmarking', name: f.name, status: 'running', cats: f.cats });
        f.scores = await bench(f, f.cats);
        const best = Math.max(0, ...Object.values(f.scores).map((s) => s.score || 0));
        emit({ type: 'item', stage: 'benchmarking', name: f.name, status: best >= MIN_SCORE ? 'ok' : 'weak', scores: f.scores, auto: f.auto });
      });

      emit({ type: 'stage', stage: 'choosing', note: 'Keeping the best few per category' });
      const keep = new Set(), ranking = {};
      for (const cat of Object.keys(CATEGORIES)) {
        const ranked = field.filter((f) => f.scores[cat]?.score >= MIN_SCORE).sort((a, b) => b.scores[cat].score - a.scores[cat].score);
        ranking[cat] = ranked.map((f) => ({ definition: f.definition, name: f.name, score: f.scores[cat].score }));
        // Indexers added by hand count toward the four, so no more are kept than needed
        for (const f of ranked.slice(0, KEEP_PER_CATEGORY)) if (f.auto) keep.add(f);
        // General sites tend to win on raw numbers. A close specialist (Nyaa for anime, YTS for movies) also stays:
        // its releases are better sorted and named, and it keeps a category working if the big sites go down.
        const top = ranked[0]?.scores[cat].score ?? 0, special = (f) => f.cats.length <= 2;
        if (!ranked.slice(0, KEEP_PER_CATEGORY).some((f) => f.auto && special(f))) {
          const s = ranked.find((f) => f.auto && special(f) && f.scores[cat].score >= 80 && top - f.scores[cat].score <= 12);
          if (s) keep.add(s);
        }
      }
      // Also keep candidates that weren't picked, at the end of the ranking, as replacements for the nightly check
      for (const cat of Object.keys(CATEGORIES)) for (const def of candidates) if (coverage(def).includes(cat) && !ranking[cat].some((r) => r.definition === def.definitionName)) ranking[cat].push({ definition: def.definitionName, name: def.name, score: 0 });
      let kept = [...keep].sort((a, b) => Math.max(...Object.values(b.scores).map((s) => s.score || 0)) - Math.max(...Object.values(a.scores).map((s) => s.score || 0))).slice(0, MAX_AUTO);
      const keepIds = new Set(kept.map((k) => k.id));
      for (const f of field.filter((x) => x.auto && !keepIds.has(x.id))) {
        await P(`/indexer/${f.id}`, { method: 'DELETE' }).catch(() => {});
        result.removed.push(f.name); emit({ type: 'item', stage: 'choosing', name: f.name, status: 'removed' });
      }
      // Anything else tagged radiant-auto (say, an add that Prowlarr finished after Radiant stopped waiting) goes too
      for (const x of await P('/indexer')) if (x.tags.includes(autoTag) && !keepIds.has(x.id)) { await P(`/indexer/${x.id}`, { method: 'DELETE' }).catch(() => {}); result.removed.push(x.name); emit({ type: 'item', stage: 'choosing', name: x.name, status: 'removed' }); }
      const now = Date.now();
      // Earlier auto picks that are still in Prowlarr stay on the list
      const stillThere = new Set((await P('/indexer')).map((x) => x.id));
      state.auto = Object.fromEntries(Object.entries(state.auto).filter(([id]) => stillThere.has(Number(id))));
      for (const f of kept) {
        state.auto[f.id] = { name: f.name, definition: f.definition, cats: f.cats, scores: f.scores, flare: f.flare, lastChecked: now, fails: 0, lastError: null,
          history: [{ at: now, score: Math.max(...Object.values(f.scores).map((s) => s.score || 0)), ms: median(Object.values(f.scores).map((s) => s.ms)) }] };
        result.picked.push({ name: f.name, scores: Object.fromEntries(Object.entries(f.scores).map(([k, v]) => [k, v.score])) });
        emit({ type: 'item', stage: 'choosing', name: f.name, status: 'picked', scores: f.scores });
      }
      for (const f of field.filter((x) => !x.auto)) state.hand[f.id] = { name: f.name, scores: f.scores, lastChecked: now };
      state.ranking = ranking;
      state.lastRun = { at: now, seconds: Math.round((now - t0) / 1000), tried: candidates.length, ...result };
      await save();
      await resumeSync();
      emit({ type: 'done', note: `Kept ${result.picked.length}, removed ${result.removed.length}`, result: state.lastRun });
      notify?.({ title: 'Indexers chosen', message: `Radiant kept ${result.picked.length} indexers: ${result.picked.map((p) => p.name).join(', ')}.`, tags: ['mag'], kind: 'indexers' });
    } catch (e) {
      log('indexer finder failed:', e.message);
      await resumeSync().catch(() => {});
      emit({ type: 'error', note: clean(e) });
      state.lastRun = { at: Date.now(), error: e.message, ...result }; await save();
    }
  }

  // Every night: re-test and re-score the auto indexers. Three failed nights in a row turn one off, and the next-best candidate is tried.
  async function nightly() {
    await load();
    const all = await P('/indexer'), byId = new Map(all.map((x) => [x.id, x]));
    const autoTag = await tagId(AUTO), flareTag = await tagId(FLARE);
    const report = [];
    for (const [id, rec] of Object.entries(state.auto)) {
      const ix = byId.get(Number(id));
      if (!ix) { delete state.auto[id]; continue; }
      if (!ix.enable) continue;
      let err = null;
      try { await P('/indexer/test', { method: 'POST', body: ix }); } catch (e) { err = clean(e); }
      if (!err) {
        const s = await bench(ix, rec.cats, 1, 1);
        for (const [cat, v] of Object.entries(s)) rec.scores[cat] = { ...v, score: Math.round(0.7 * (rec.scores[cat]?.score ?? v.score) + 0.3 * v.score) };
      }
      rec.fails = err ? (rec.fails || 0) + 1 : 0; rec.lastError = err; rec.lastChecked = Date.now();
      rec.history = [...(rec.history || []), { at: Date.now(), score: Math.max(0, ...Object.values(rec.scores).map((x) => x.score || 0)), error: err }].slice(-30);
      if (rec.fails >= 3) {
        await P(`/indexer/${id}?forceSave=true`, { method: 'PUT', body: { ...ix, enable: false } });
        rec.disabled = Date.now();
        report.push(`${rec.name} failed three nights in a row and was turned off`);
        notify?.({ title: 'Indexer turned off', message: `${rec.name} failed three nights in a row (${err}). Radiant is trying another one.`, tags: ['warning'], priority: 4, kind: 'indexers' });
        await replace(rec, all, autoTag, flareTag, report);
      }
    }
    state.nightly = { at: Date.now(), report }; await save();
    return report;
  }
  async function replace(gone, all, autoTag, flareTag, report) {
    const have = new Set(all.map((x) => x.definitionName)), schema = await P('/indexer/schema');
    for (const cat of gone.cats) {
      for (const r of state.ranking[cat] || []) {
        if (have.has(r.definition)) continue;
        const def = schema.find((s) => s.definitionName === r.definition);
        if (!def) continue;
        try {
          const { ix, flare } = await add(def, autoTag, flareTag, '');
          await P('/indexer/test', { method: 'POST', body: ix });
          const scores = await bench(ix, coverage(def), 1, 2);
          state.auto[ix.id] = { name: def.name, definition: def.definitionName, cats: coverage(def), scores, flare, lastChecked: Date.now(), fails: 0, lastError: null, history: [], replaced: gone.name };
          report.push(`${def.name} replaces ${gone.name} for ${CATEGORIES[cat].name}`);
          return;
        } catch { have.add(r.definition); }
      }
    }
  }

  // What the Indexers page shows
  async function list() {
    await load();
    const [all, status, schema] = await Promise.all([P('/indexer'), P('/indexerstatus').catch(() => []), P('/indexer/schema').catch(() => [])]);
    const autoTag = (await P('/tag')).find((t) => t.label === AUTO)?.id, flareTag = (await P('/tag')).find((t) => t.label === FLARE)?.id;
    const bad = new Map(status.map((s) => [s.indexerId, s]));
    const active = all.map((x) => {
      const auto = x.tags.includes(autoTag), rec = (auto ? state.auto[x.id] : state.hand[x.id]) || {};
      const sc = rec.scores || {}, best = Object.values(sc).map((s) => s.score).filter((s) => s != null);
      const st = bad.get(x.id);
      return { id: x.id, name: x.name, definition: x.definitionName, auto, enabled: x.enable, cats: coverage(x), scores: Object.fromEntries(Object.entries(sc).map(([k, v]) => [k, v.score])),
        score: best.length ? Math.max(...best) : null, ms: median(Object.values(sc).map((s) => s.ms)), lastChecked: rec.lastChecked || null, flare: x.tags.includes(flareTag),
        status: !x.enable ? 'off' : st?.disabledTill && Date.parse(st.disabledTill) > Date.now() ? 'failing' : rec.fails ? 'failing' : 'ok', lastError: rec.lastError || null, fails: rec.fails || 0 };
    }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    const needsAccount = schema.filter((s) => (s.privacy === 'semiPrivate' || s.privacy === 'private') && s.protocol === 'torrent' && /^en/.test(s.language) && coverage(s).length && !ADULT.test(`${s.definitionName} ${s.name} ${s.description}`))
      .map((s) => ({ name: s.name, privacy: s.privacy, cats: coverage(s), url: s.indexerUrls?.[0] || null, about: (s.description || '').slice(0, 160) }))
      .sort((a, b) => (a.privacy === 'semiPrivate' ? 0 : 1) - (b.privacy === 'semiPrivate' ? 0 : 1) || b.cats.length - a.cats.length || a.name.localeCompare(b.name));
    return { active, needsAccount, lastRun: state.lastRun, nightly: state.nightly, running: !!running, ranking: state.ranking };
  }
  async function setEnabled(id, on) {
    const ix = await P(`/indexer/${Number(id)}`);
    await P(`/indexer/${ix.id}?forceSave=true`, { method: 'PUT', body: { ...ix, enable: !!on } });
    if (on && state?.auto[ix.id]) { state.auto[ix.id].fails = 0; await save(); }
    return { ok: true };
  }
  // Which enabled indexers can search a category, for Radiant's own searches
  let capsCache = null;
  async function forCategory(cat) {
    if (!capsCache || Date.now() - capsCache.at > 10 * 60 * 1000) capsCache = { at: Date.now(), list: (await P('/indexer')).filter((x) => x.enable) };
    return capsCache.list.filter((x) => coverage(x).includes(cat)).map((x) => x.id);
  }

  return {
    start() { if (!running) running = find().finally(() => { running = null; capsCache = null; }); return { started: true }; },
    running: () => !!running, feed: () => feed,
    subscribe(f) { listeners.add(f); return () => listeners.delete(f); },
    list, setEnabled, forCategory, nightly, async boot() { await load(); await resumeSync().catch((e) => log('resume sync:', e.message)); },
  };
}
