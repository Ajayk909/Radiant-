// Where to read a manga or manhwa officially (AniList keeps every licensed site), and a watching list:
// Radiant checks the series twice a day and sends an alert when an official English release appears,
// or when it shows up on your indexers as something to download.
import fs from 'node:fs/promises';
import path from 'node:path';

const FILE = path.join(process.env.DATA_DIR || '/data', 'watching.json');
const FIELDS = 'id siteUrl isLicensed status countryOfOrigin format chapters title { english romaji } synonyms coverImage { large } externalLinks { site url type language }';
const fail = (status, msg) => Object.assign(new Error(msg), { status });

async function ani(query, variables) {
  const r = await fetch('https://graphql.anilist.co', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'Radiant (home media app)' },
    body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(12000),
  }).catch(() => { throw fail(502, "Couldn't reach AniList."); });
  if (!r.ok) throw fail(r.status === 404 ? 404 : 502, r.status === 404 ? "AniList doesn't know that series." : `AniList said ${r.status}.`);
  return (await r.json()).data?.Media;
}

// How each official site charges, so the free ones can come first. Sites not listed show no label.
const ACCESS = [
  [/^(naver webtoon|webtoon|line webtoon|comic walker|manga plus|mangaplus|shonen jump\+|ganma)/i, 'free', 'Free'],
  [/^(tapas|pocket comics|webcomics|webnovel|k manga|comikey|inkr|kakaopage|kakao webtoon|piccoma|line manga|naver series|zebrack|bilibili)/i, 'wait', 'Free with waits'],
  [/^(tappytoon)/i, 'some', 'Some free'],
  [/^(manta|azuki|shonen jump|viz)/i, 'paid', 'Subscription'],
  [/^(lezhin|bookwalker|amazon|kindle|comixology|apple books|google play|kobo)/i, 'paid', 'Paid'],
  [/^(yen press|seven seas|kodansha|j-novel|ize press|tokyopop|dark horse|square enix)/i, 'paid', 'Buy volumes'],
];
const access = (site) => { const hit = ACCESS.find(([re]) => re.test(site || '')); return hit ? { cost: hit[1], price: hit[2] } : { cost: null, price: null }; };
const ORDER = { free: 0, wait: 1, some: 2, paid: 3 };

// Free and official, for any series: search the big free platforms and your library's apps
const searches = (title, country) => {
  const q = encodeURIComponent(title);
  return [
    ...(country === 'JP' ? [] : [{ site: 'WEBTOON', url: `https://www.webtoons.com/en/search?keyword=${q}`, language: 'Search', kind: 'Search', cost: 'free', price: 'Free' }]),
    { site: 'Tapas', url: `https://tapas.io/search?q=${q}`, language: 'Search', kind: 'Search', cost: 'wait', price: 'Free with waits' },
    { site: 'Libby (OverDrive)', url: `https://www.overdrive.com/search?q=${q}`, language: 'Library', kind: 'Search', cost: 'free', price: 'Free with a library card' },
    { site: 'hoopla', url: `https://www.hoopladigital.com/search?q=${q}&type=direct`, language: 'Library', kind: 'Search', cost: 'free', price: 'Free with a library card' },
  ];
};

// Official sites, English first, then the original language, then the rest
const LANG = { KR: 'Korean', JP: 'Japanese', CN: 'Chinese', TW: 'Chinese' };
function shape(m) {
  const own = LANG[m.countryOfOrigin];
  const links = (m.externalLinks || []).filter((l) => l.url && /^https:\/\//.test(l.url) && ['STREAMING', 'INFO'].includes(l.type))
    .map((l) => ({ site: l.site, url: l.url, language: l.language || 'Other', kind: l.type === 'INFO' ? 'Publisher' : 'Read', ...access(l.site) }));
  const rank = (l) => (l.language === 'English' ? 0 : l.language === own ? 1 : 2);
  links.sort((a, b) => rank(a) - rank(b) || (ORDER[a.cost] ?? 2) - (ORDER[b.cost] ?? 2) || (a.kind === 'Read' ? -1 : 1));
  const english = links.filter((l) => l.language === 'English');
  return {
    id: m.id, title: m.title.english || m.title.romaji, original: m.title.romaji, names: [m.title.english, m.title.romaji, ...(m.synonyms || [])].filter(Boolean),
    status: { RELEASING: 'Ongoing', FINISHED: 'Finished', HIATUS: 'On hiatus', CANCELLED: 'Cancelled', NOT_YET_RELEASED: 'Not out yet' }[m.status] || null,
    chapters: m.chapters || null, cover: m.coverImage?.large || null, anilist: m.siteUrl,
    english: english.length > 0, free: english.some((l) => ['free', 'wait', 'some'].includes(l.cost)), links,
    searches: searches(m.title.english || m.title.romaji, m.countryOfOrigin),
  };
}
const memo = new Map();
export async function where({ id, title }) {
  const key = id ? `i${id}` : `t${String(title || '').toLowerCase()}`;
  const had = memo.get(key);
  if (had && Date.now() - had.at < 12 * 3600e3) return had.data;
  if (!id && !String(title || '').trim()) throw fail(400, 'Which series?');
  const m = id ? await ani(`query($id:Int){Media(id:$id,type:MANGA){${FIELDS}}}`, { id: Number(id) })
    : await ani(`query($s:String){Media(search:$s,type:MANGA,isAdult:false){${FIELDS}}}`, { s: String(title).slice(0, 120) });
  if (!m) throw fail(404, "AniList doesn't know that series.");
  const data = shape(m);
  memo.set(key, { at: Date.now(), data }); memo.set(`i${data.id}`, { at: Date.now(), data });
  return data;
}

// ---- Watching ----
let list = null;
const load = async () => (list ??= await fs.readFile(FILE, 'utf8').then(JSON.parse).catch(() => []));
const save = async () => { await fs.mkdir(path.dirname(FILE), { recursive: true }); await fs.writeFile(FILE, JSON.stringify(list, null, 1)); };
export async function watching() { return load(); }
export async function add({ id, title }) {
  const w = await where({ id, title });
  await load();
  if (!list.some((x) => x.id === w.id)) {
    list.unshift({ id: w.id, title: w.title, cover: w.cover, added: Date.now(), english: w.english, status: w.status, found: [] });
    await save();
  }
  return list;
}
export async function drop(id) { await load(); list = list.filter((x) => x.id !== Number(id)); await save(); return list; }

// A release is about this series when its name holds one of the series' names (punctuation and case aside)
const flat = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();
export const matches = (release, names) => { const r = ` ${flat(release)} `; return names.map(flat).filter((n) => n.length >= 4).some((n) => r.includes(` ${n} `)); };

// Twice a day: new official English release, finished series, and downloads on your indexers
export async function check({ notify, search }) {
  await load();
  for (const x of list) {
    try {
      const w = await where({ id: x.id });
      if (w.english && !x.english) {
        const l = w.links.find((k) => k.language === 'English' && k.kind === 'Read') || w.links.find((k) => k.language === 'English');
        await notify({ title: '📚 Now official in English', message: `${w.title} is on ${l?.site || 'an English service'}.`, click: l?.url, tags: ['books'], kind: 'books' });
      }
      if (w.status === 'Finished' && x.status && x.status !== 'Finished') await notify({ title: '📚 Series finished', message: `${w.title} has ended${w.chapters ? ` at ${w.chapters} chapters` : ''}. A full pack may turn up soon.`, tags: ['books'], kind: 'books' });
      Object.assign(x, { english: w.english, status: w.status, title: w.title, cover: w.cover || x.cover });
      const found = (await Promise.all([...new Set(w.names.slice(0, 2))].map((n) => search(n).catch(() => [])))).flat();
      const hits = [...new Map(found.map((r) => [r.title, r])).values()].filter((r) => matches(r.title, w.names) && !x.found.includes(r.title));
      if (hits.length) {
        await notify({ title: '📚 Found on your indexers', message: `${w.title}: ${hits[0].title}${hits.length > 1 ? ` and ${hits.length - 1} more` : ''}`, tags: ['books'], kind: 'books' });
        x.found = [...x.found, ...hits.map((r) => r.title)].slice(-50);
      }
      x.checked = Date.now();
    } catch { /* AniList or Prowlarr down: try again next time */ }
    await new Promise((r) => setTimeout(r, 2500)); // gentle on AniList
  }
  await save();
}
