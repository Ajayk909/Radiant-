// Reads a release name: which season and episode(s) it holds, whether it is a whole-season pack, a batch,
// a movie or a special, and the group that made it. Then places it against TMDB's seasons for the show,
// so "Bleach Thousand-Year Blood War S01E48", "[SubsPlease] Bleach - Sennen Kessen Hen - 47" and
// "Bleach S17E49" all land on TMDB's season 2 (Thousand-Year Blood War).

const ROMAN = { ii: 2, iii: 3, iv: 4, v: 5, vi: 6 };
const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, final: 99 };
export const flat = (s) => String(s || '').replace(/&amp;/g, '&').toLowerCase().replace(/['’`]/g, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();

// Bits of a release name that look like numbers but aren't episodes
const NOISE = [
  /\[[0-9a-f]{8}\]/gi, /\(([0-9a-f]{8})\)/gi, // CRC hashes
  /\b(2160|1080|720|576|540|480|360)[pi]\b/gi, /\b(4k|uhd)\b/gi, /\b[xh][ .]?26[45]\b/gi, /\bhevc\b|\bavc\b|\bav1\b/gi,
  /\b(10|8)[ -]?bits?\b/gi, /\b(aac|ac3|eac3|ddp?|dd\+|flac|opus|dts(-hd)?|truehd|atmos|mp3)[ .]?\d([ .]\d)?\b/gi, /\b\d\.\d\b/g,
  /\b(19[3-9]\d|20[0-4]\d)\b/g, // years
  /\bv\d\b/gi, /\b(web-?dl|webrip|web|bluray|bdrip|bd|hdtv|dvdrip|remux)\b/gi, /\b\d{3,4}x\d{3,4}\b/gi, /\b(5|7|2)[ .]1\b/g, /\b\d+(\.\d+)?\s?(gb|mb)\b/gi,
];
const clean = (t) => { let s = ` ${String(t).replace(/(\d)v\d\b/g, '$1').replace(/[._]/g, ' ')} `; for (const re of NOISE) s = s.replace(re, ' '); return s; };
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// names: what the show (and its arcs) are called; a bare number right after one of them is an episode ("Naruto Shippuden 215")
export function parse(title, names = []) {
  const t = String(title || '');
  const r = { season: null, seasonTo: null, episode: null, episodeTo: null, absolute: null, absoluteTo: null, pack: null, movie: false, special: false, group: null, of: null };
  const g = t.match(/^\s*\[([^\]]{2,30})\]/) || t.match(/-([A-Za-z0-9]{2,20})(\s*\(.*\))?(\.\w{2,4})?\s*$/);
  if (g) r.group = g[1];
  const s = clean(t);
  let m;
  // S01E05, S01E05-E07, S01E05E06, S1 E5, 1x05
  if ((m = s.match(/\bS(\d{1,2})\s?E(\d{1,4})(?:(?:\s?-\s?E?|E)(\d{1,4}))?\b/i)) || (m = s.match(/\b(\d{1,2})x(\d{2,3})(?:-(\d{2,3}))?\b/))) {
    r.season = +m[1]; r.episode = +m[2]; if (m[3] && +m[3] > r.episode) r.episodeTo = +m[3];
  } else if ((m = s.match(/\bS(\d{1,2})-S?(\d{2})\b|\bS(\d{1,2})\s?-\s?S(\d{1,2})\b/i))) {
    r.season = +(m[1] || m[3]); r.seasonTo = +(m[2] || m[4]); r.pack = 'seasons';
  } else if ((m = [...s.matchAll(/\bS(\d{1,2})\b(?!\s?E\d)/gi)].map((x) => +x[1])).length >= 2 && new Set(m).size >= 2) {
    r.season = Math.min(...m); r.seasonTo = Math.max(...m); r.pack = 'seasons';
  } else if ((m = s.match(/\bSeasons?[:\s]*(\d{1,2})(?:-|~|\s+to\s+|\s*&\s*|\s+and\s+)(\d{1,2})\b/i))) {
    r.season = +m[1]; r.seasonTo = +m[2]; r.pack = 'seasons';
  } else if ((m = s.match(/\bS(\d{1,2})\b(?!\s?E\d)/i)) || (m = s.match(/\bSeason[:\s]*(\d{1,2})\b/i)) || (m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)\s+Season\b/i)) || (m = s.match(/\(TV-?(\d)\b/i))) {
    r.season = +m[1];
  }
  if (!r.season && (m = s.match(/\b(first|second|third|fourth|fifth|sixth|seventh|final)\s+season\b/i))) r.season = ORD[m[1].toLowerCase()];
  if (!r.season && (m = s.match(/\s(II|III|IV|V|VI)(?=\s|$|:)/))) r.season = ROMAN[m[1].toLowerCase()];
  if ((m = s.match(/\b(?:cour|part)\s*(\d)\b/i))) r.part = +m[1];
  if ((m = s.match(/\[(\d{1,4})\s+of\s+(\d{1,4})\]/i)) || (m = s.match(/Episodes?:?\s*\d{1,4}\s*-\s*(\d{1,4})\s+of\s+(\d{1,4})/i))) r.of = [+m[1], +m[2]];

  // Episodes without a season: "- 50", "E50", "Ep 50", "Episode 50", "#50", batches "01-12", "(01~26)", "Show 215"
  if (r.episode == null) {
    const range = s.match(/(?:^|[\s(\[])(?:E|EP|Ep\.?|Episodes?:?)?\s?(\d{1,4})\s*(?:-|~|to)\s*(\d{1,4})(?=[\s)\]]|$)/i);
    if (range && +range[2] > +range[1] && +range[2] - +range[1] < 2000 && !r.seasonTo) {
      r.absolute = +range[1]; r.absoluteTo = +range[2]; r.pack = 'batch';
    } else if ((m = s.match(/\s-\s(\d{1,4})(?=[\s\[(]|$)/)) || (m = s.match(/\b(?:E|EP|Ep\.?|Episode)\s?(\d{1,4})\b/i)) || (m = s.match(/\s#(\d{1,4})\b/))) {
      r.absolute = +m[1];
    } else {
      for (const n of names.map(flat).filter((x) => x.length >= 3).sort((a, b) => b.length - a.length)) {
        const hit = ` ${flat(s)} `.match(new RegExp(` ${esc(n)} (\\d{1,4}) `));
        if (hit) { r.absolute = +hit[1]; break; }
      }
    }
    // Under a season marker ("Season 2 - 05", "S2 - 05"), the number counts within that season
    if (r.season && !r.seasonTo && r.absolute != null) { r.episode = r.absolute; r.episodeTo = r.absoluteTo; r.absolute = r.absoluteTo = null; }
  }
  if (r.of && r.episode == null && r.absolute == null) r.pack = r.of[0] >= r.of[1] ? 'season' : 'batch';
  if (r.season && r.episode == null && r.absolute == null && !r.pack) r.pack = 'season';
  if (/\b(complete|integrale|all seasons|full series|collection)\b/i.test(s) && r.episode == null && r.absolute == null && r.pack !== 'season') r.pack = 'complete';
  if (/\b(complete|integrale)\b/i.test(s) && r.pack === 'batch' && r.absoluteTo != null) r.wide = true; // "Complete (001-500)": may cover the whole show
  if (/\b(complete series|all seasons|full series|the complete collection)\b/i.test(s) && r.episode == null && r.absolute == null) r.pack = r.seasonTo ? 'seasons' : 'complete';
  // Manga and comic volumes ("v01-40 (Digital)") are books, not episodes
  if (/\bdigital\b[^)]*\)|\bscanlation\b|\bv\d{1,3}\s*-\s*\d{1,3}\b|\bvol(ume)?s?\.?\s*\d/i.test(t) && r.episode == null && !r.season) r.book = true;
  if (/\bbatch\b/i.test(s) && !r.pack) r.pack = r.absolute != null || r.episodeTo != null ? 'batch' : r.season ? 'season' : 'complete';
  if (r.episodeTo != null && !r.pack && r.episodeTo - r.episode >= 2) r.pack = 'batch';
  if (/\b(movie|movies|film|gekijouban)\b/i.test(s) && r.episode == null && r.absolute == null && !['complete', 'seasons'].includes(r.pack)) r.movie = true;
  if ((/\b(OVA|OAD|ONA|Specials?|SP\d*)\b/.test(s) || r.season === 0) && !['complete', 'seasons'].includes(r.pack) && !(r.season > 0 && r.episode == null)) r.special = true;
  return r;
}

// Season names that are just numbers ("Season 2", "Series 3"); "S1 • Kazekage Rescue" keeps its arc part
const arcName = (name) => {
  const n = String(name || '').replace(/^S\d+\s*•\s*/, '');
  return /^(season|series)\s*\d+$/i.test(n) || /^specials$/i.test(n) ? null : n;
};
const STOP = new Set('the a an of and no to in on part season series tv web dl multi subs sub dual audio english eng japanese jap raw raws weekly repack proper hd complete batch vostfr subfrench x'.split(' '));
const words = (x) => flat(x).split(' ').filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w) && w.length > 1);

// Other names an arc goes by, learned from the results themselves: a phrase that only ever shows up next to
// that arc's English name ("Sennen Kessen" next to "Thousand-Year Blood War") stands for the arc.
function learn(titles, seasons, names) {
  const shown = new Set(names.map(flat));
  const arcs = seasons.filter((x) => x.n > 0 && arcName(x.name)).map((x) => ({ x, key: flat(arcName(x.name)) })).filter((a) => a.key.length >= 5 && !shown.has(a.key));
  if (!arcs.length) return Object.assign(new Map(), { lengths: lengths(titles) });
  const show = new Set(names.flatMap(words)), seen = new Map(), clash = new Map(); // phrase -> Map(season -> count); phrase -> seasons named outright
  for (const t of titles) {
    const f = ` ${flat(t)} `, hit = arcs.filter((a) => f.includes(` ${a.key} `)).map((a) => a.x.n);
    const w = words(t).filter((x) => !show.has(x));
    const phrases = new Set();
    for (let i = 0; i < w.length - 1; i++) phrases.add(`${w[i]} ${w[i + 1]}`);
    const said = hit.length ? null : parse(t).season;
    for (const p of phrases) {
      if (said) { if (!clash.has(p)) clash.set(p, new Set()); clash.get(p).add(said); }
      if (!seen.has(p)) seen.set(p, new Map());
      const k = hit.length === 1 ? hit[0] : 0;
      seen.get(p).set(k, (seen.get(p).get(k) || 0) + 1);
    }
  }
  const out = new Map();
  for (const [p, by] of seen) {
    const tagged = [...by].filter(([k]) => k);
    if (tagged.length !== 1 || tagged[0][1] < 2) continue; // seen with exactly one arc, at least twice
    if (arcs.some((a) => a.key.includes(p))) continue;
    if ([...(clash.get(p) || [])].some((x) => x !== tagged[0][0])) continue; // also seen with another season named outright
    out.set(p, tagged[0][0]);
  }
  out.lengths = lengths(titles);
  return out;
}
// How long each season is by the groups' own count: the highest SxxEyy seen (only when that season ends in the results)
function lengths(titles) {
  const max = new Map();
  for (const t of titles) { const p = parse(t); if (p.season && p.episode && !p.seasonTo) max.set(p.season, Math.max(max.get(p.season) || 0, p.episodeTo || p.episode)); if (p.season && p.of && p.of[0] === p.of[1]) max.set(p.season, Math.max(max.get(p.season) || 0, p.of[1])); }
  return max;
}

// Where this release sits among TMDB's seasons.
// seasons: [{ n, name, episodes }] from TMDB (0 = specials). names: what the show is called. aka: learned phrases -> season
export function place(title, seasons = [], names = [], aka = new Map()) {
  const list = seasons.filter((x) => x.n > 0);
  const arcNames = list.map((x) => arcName(x.name)).filter(Boolean);
  const p = parse(title, [...names, ...arcNames]), s = ` ${flat(title)} `;
  // A season named after an arc wins: groups number inside it
  const named = list.filter((x) => arcName(x.name)).flatMap((x) => {
    const f = flat(arcName(x.name));
    return [f, f.replace(/\b(arc|hen|part \d+)\b/g, ' ').replace(/\s+/g, ' ').trim()].filter((a) => a.length >= 5 && !names.some((n) => flat(n) === a || flat(n).startsWith(`${a} `))).map((a) => [a, x]);
  }).sort((a, b) => b[0].length - a[0].length);
  let arc = named.find(([a]) => s.includes(` ${a} `))?.[1] || null;
  if (!arc && !(p.season && list.some((x) => x.n === p.season))) for (const [phrase, n] of aka) if (s.includes(` ${phrase} `)) { arc = list.find((x) => x.n === n); break; }
  const out = { ...p, tmdbSeason: null, tmdbEpisode: null, tmdbEpisodeTo: null, sure: true, via: null };
  const before = (n) => list.filter((x) => x.n < n).reduce((a, x) => a + (x.episodes || 0), 0);
  if (p.book) return { ...out, kind: 'other' };
  if (p.pack === 'complete' || p.pack === 'seasons') return { ...out, kind: 'complete', tmdbSeason: p.season, tmdbSeasonTo: p.seasonTo };
  if (p.movie && p.episode == null && p.absolute == null) return { ...out, kind: 'movie' };
  if (p.special) return { ...out, kind: 'special', tmdbSeason: 0 };
  if (arc) {
    out.tmdbSeason = arc.n; out.via = 'arc';
    const e = p.episode ?? p.absolute, eTo = p.episodeTo ?? p.absoluteTo;
    // Some count from the show's first episode; bring those back inside the arc
    const shift = e != null && arc.episodes && e > arc.episodes && e - before(arc.n) >= 1 ? before(arc.n) : 0;
    out.tmdbEpisode = e != null ? e - shift : null; out.tmdbEpisodeTo = eTo != null ? eTo - shift : null;
    if (e != null && arc.episodes && out.tmdbEpisode > arc.episodes) out.sure = false;
  } else if (p.season && p.season !== 99) {
    out.tmdbSeason = p.season; out.tmdbEpisode = p.episode; out.tmdbEpisodeTo = p.episodeTo;
    const known = list.find((x) => x.n === p.season);
    if (list.length && !known && p.season > list[list.length - 1].n) {
      // TMDB folds later seasons into fewer ("Oshi no Ko S3" is part of TMDB's season 1): count on from the groups' own season lengths
      const last = list[list.length - 1], lens = aka.lengths || new Map();
      let off = 0, ok = true;
      for (let k = last.n; k < p.season; k++) { const l = k === last.n && k === 1 ? lens.get(1) : lens.get(k); if (!l) { ok = false; break; } off += l; }
      out.tmdbSeason = last.n; out.tmdbEpisode = ok && p.episode != null ? off + p.episode : null; out.tmdbEpisodeTo = ok && p.episodeTo != null ? off + p.episodeTo : null;
      out.groupSeason = p.season; out.sure = false;
    } else if (list.length && !known) out.sure = false; // a season TMDB doesn't have (another numbering)
    else if (known?.episodes && p.episode > known.episodes) out.sure = false;
  } else if (p.season === 99) {
    out.tmdbSeason = list.length ? list[list.length - 1].n : null; out.tmdbEpisode = p.episode; out.tmdbEpisodeTo = p.episodeTo;
  } else if (p.absolute != null) {
    // Plain episode numbers: count through TMDB's seasons ("One Piece - 1100" is in a later season)
    let left = p.absolute, hit = null;
    for (const x of list) { if (!x.episodes) break; if (left <= x.episodes) { hit = x; break; } left -= x.episodes; }
    out.via = 'count';
    if (hit) {
      out.tmdbSeason = hit.n; out.tmdbEpisode = left;
      if (p.absoluteTo != null) { const end = p.absoluteTo - (p.absolute - left); out.tmdbEpisodeTo = end; if (end > hit.episodes) out.sure = false; }
    } else if (list.length <= 1) { out.tmdbSeason = list[0]?.n || 1; out.tmdbEpisode = p.absolute; out.tmdbEpisodeTo = p.absoluteTo; out.sure = list.length === 1 && !list[0].episodes; }
    else out.sure = false;
  }
  const whole = (o) => { const x = list.find((y) => y.n === o.tmdbSeason); return o.tmdbEpisode === 1 && x?.episodes && o.tmdbEpisodeTo >= x.episodes; };
  if (p.wide && p.absoluteTo != null && list.length > 1 && p.absoluteTo > (list[0].episodes || Infinity)) return { ...out, kind: 'complete', tmdbSeason: null, tmdbSeasonTo: null };
  // A pack of one part of a season ("Cour 3") holds some of its episodes, not all
  if (p.part && out.tmdbSeason && out.tmdbEpisode == null && (p.pack === 'season' || p.pack === 'batch' || (!p.episode && p.absolute == null))) return { ...out, kind: 'batch', part: p.part };
  const kind = p.pack === 'season' ? 'season'
    : p.pack === 'batch' ? (whole(out) ? 'season' : 'batch')
    : out.tmdbEpisode != null || p.episode != null || p.absolute != null ? 'episode'
    : out.tmdbSeason ? 'season' : 'unknown';
  // A release with a year and nothing else, in a show's results, is almost always a film ("Infinity Castle 2025")
  if (kind === 'unknown' && /\b(19[5-9]\d|20[0-4]\d)\b/.test(title) && !/\b(flac|mp3|ost|soundtrack|imagesong|album)\b/i.test(title)) return { ...out, kind: 'movie' };
  return { ...out, kind };
}

// Is this release the show at all? Its name has to start with one of the show's names (after a [group] tag).
// Words between that name and the season marker that aren't an arc, a year or a country mean a spin-off
// ("My Hero Academia Vigilantes S02E01", "Stranger Things Tales from 85 S01").
const compact = (x) => flat(x).replace(/ /g, '');
const FILLER = new Set('the us uk tv part cour season series complete collection remastered remaster uncut extended dub dubbed dual audio multi subs sub eng english jap raw vostfr ita web ii iii iv 2nd 3rd 4th 5th final'.split(' '));
const PREFIX = /^(tenrai sensei|anime time|animetime)\s+/;
// Cut a name off the front of a flat string, ignoring spaces ("rezero kara..." vs "re zero kara...")
function cut(f, n) {
  const want = n.replace(/ /g, ''); let got = '', i = 0;
  const w = f.split(' ');
  while (i < w.length && got.length < want.length) got += w[i++];
  return got === want ? ` ${w.slice(i).join(' ')} ` : null;
}
export function belongs(title, names = [], arcs = []) {
  const ns = [...new Set(names.map(flat).filter((n) => n.replace(/ /g, '').length >= 4))].sort((a, b) => b.length - a.length);
  const strip = (x) => flat(String(x).replace(/^\s*((\[[^\]]*\]|\([^)]*\)|【[^】]*】)\s*)+/, '')).replace(/^(gekijouban|gekijoban|movie|the movie)\s+/, '').replace(PREFIX, '');
  // Russian-tracker style names list several titles: "Saga of Vinland (TV-2) / Vinland Saga Season 2"
  const parts = String(title).split(/\s\/\s/).slice(0, 4);
  for (const part of parts) {
    const head = strip(part.split(/[([|【]/)[0] || part), full = strip(part);
    const n = ns.find((x) => cut(head, x) != null || head === x || cut(head, x.replace(/^the /, '')) != null) || ns.find((x) => cut(full, x) != null);
    if (!n) continue;
    const rest = cut(head, n) ?? cut(head, n.replace(/^the /, '')) ?? ' ';
    // Words between the name and an SxxEyy marker that aren't an arc, a year or a country mean a spin-off
    const marker = rest.match(/ s\d{1,2}(e\d+)? /);
    if (!marker) return true;
    let between = `${rest.slice(0, marker.index)} `;
    for (const a of [...arcs.map(flat), ...ns].sort((a, b) => b.length - a.length)) between = between.replace(` ${a} `, ' ');
    const extra = between.split(' ').filter((w) => w && !FILLER.has(w) && !/^(19|20)\d\d$/.test(w) && w.length > 1);
    return extra.length === 0;
  }
  return false;
}

// Every release of one search, placed together (so arc names can be learned from the whole list)
export function placeAll(titles, seasons = [], names = []) {
  const aka = learn(titles, seasons, names), arcs = seasons.map((x) => arcName(x.name)).filter(Boolean);
  return titles.map((t) => {
    if (names.length && !belongs(t, names, [...arcs, ...aka.keys()])) return { kind: 'other', tmdbSeason: null, sure: true, group: parse(t).group };
    return place(t, seasons, names, aka);
  });
}

// Does a release fit what was picked? want: { season, episode } (episode null = the whole season; season 'other' = movies and specials)
export function fits(pl, want) {
  if (!want?.season) return true;
  if (want.season === 'other') return ['movie', 'special'].includes(pl.kind);
  if (pl.kind === 'complete') return pl.tmdbSeason == null || (want.season >= pl.tmdbSeason && want.season <= (pl.tmdbSeasonTo ?? pl.tmdbSeason));
  if (pl.tmdbSeason !== want.season) return false;
  if (want.episode == null) return true;
  if (pl.kind === 'season') return true;
  if (pl.part && pl.tmdbEpisode == null) return false; // which episodes a part holds isn't known
  const a = pl.tmdbEpisode, b = pl.tmdbEpisodeTo ?? a;
  return a != null && want.episode >= a && want.episode <= b;
}

// A tidy name: "Thousand-Year Blood War · Episode 48", "Season 2 · Episodes 1-13", "Whole season 2"
export function label(pl, seasons = []) {
  const sname = (n) => { const x = seasons.find((y) => y.n === n); return arcName(x?.name) ? arcName(x.name) : `Season ${n}`; };
  const abs = pl.via === 'count' && pl.absolute != null && pl.absolute !== pl.tmdbEpisode ? ` (#${pl.absolute}${pl.absoluteTo ? `-${pl.absoluteTo}` : ''})` : '';
  if (pl.kind === 'other') return null;
  if (pl.kind === 'movie') return 'Movie';
  if (pl.kind === 'special') return 'Special';
  if (pl.kind === 'complete') return pl.tmdbSeasonTo ? `Seasons ${pl.tmdbSeason}-${pl.tmdbSeasonTo}` : 'Complete series';
  if (pl.tmdbSeason == null) return pl.absolute != null ? `Episode ${pl.absolute}${pl.absoluteTo ? `-${pl.absoluteTo}` : ''}` : null;
  if (pl.kind === 'season') { const n = sname(pl.tmdbSeason); return /^Season/.test(n) ? `Whole ${n.toLowerCase()}` : `Whole season: ${n}`; }
  if (pl.part && pl.tmdbEpisode == null) return `${sname(pl.tmdbSeason)} · Part ${pl.part}`;
  if (pl.tmdbEpisode == null) return `${sname(pl.tmdbSeason)} · ${pl.groupSeason ? `their season ${pl.groupSeason}, ` : ''}episode ${pl.episode ?? pl.absolute}`;
  const eps = pl.tmdbEpisodeTo && pl.tmdbEpisodeTo !== pl.tmdbEpisode ? `Episodes ${pl.tmdbEpisode}-${pl.tmdbEpisodeTo}` : `Episode ${pl.tmdbEpisode}`;
  return `${sname(pl.tmdbSeason)} · ${eps}${abs}`;
}
