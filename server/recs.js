// Suggestions for the streams that download from indexers (music, audiobooks, books, games), and type-ahead
// for every search box. Only free, public, key-less sources: Deezer (music charts), Apple's charts (audiobooks),
// Open Library (books), AniList (manga, manhwa, manhua), Steam and SteamSpy (games). Each answer is kept for a while,
// and a source that fails just leaves its shelves out.
const STEAM_ART = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps';
export const notAGame = /soundtrack|\bdlc\b|steam (deck|frame|controller|machine|link)|valve index|season pass|artbook|\bsdk\b|dedicated server|playtest|\bdemo\b|wallpaper engine/i;
const UA = { 'User-Agent': 'Radiant/2.4 (home media app)', Accept: 'application/json' };

async function get(url, { timeout = 12000, method = 'GET', body } = {}) {
  const r = await fetch(url, { method, body, headers: body ? { ...UA, 'Content-Type': 'application/json' } : UA, signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(`${new URL(url).host} said ${r.status}`);
  return r.json();
}
const memo = new Map();
async function keep(key, ms, fn) {
  const had = memo.get(key);
  if (had && Date.now() - had.at < ms) return had.data;
  try { const data = await fn(); memo.set(key, { at: Date.now(), data }); return data; }
  catch (e) { if (had) return had.data; throw e; }
}
const settle = async (jobs) => (await Promise.allSettled(jobs)).flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : [])).filter((s) => s.items?.length);
const uniq = (items) => { const seen = new Set(); return items.filter((x) => { const k = x.name.toLowerCase(); return !seen.has(k) && seen.add(k); }); };

// ---- Music: Deezer charts, overall and by genre ----
const DEEZER_GENRES = [[132, 'Pop'], [116, 'Hip-hop'], [152, 'Rock'], [113, 'Dance'], [165, 'R&B'], [85, 'Alternative'], [16, 'K-pop & Asian'], [197, 'Latin'], [173, 'Film & game scores'], [98, 'Classical'], [129, 'Jazz']];
const album = (a) => ({ id: `dz${a.id}`, name: a.title, sub: a.artist?.name || '', poster: a.cover_xl || a.cover_big, query: `${a.artist?.name || ''} ${a.title}`.trim() });
async function music() {
  return keep('music', 6 * 3600e3, async () => {
    const shelf = async (g, title, note) => ({ key: `g${g}`, title, note, items: uniq(((await get(`https://api.deezer.com/chart/${g}/albums?limit=30`)).data || []).map(album)) });
    const artists = async () => ({
      key: 'artists', title: 'Artists everyone is playing', note: 'Pick one to find their albums', round: true,
      items: ((await get('https://api.deezer.com/chart/0/artists?limit=30')).data || []).map((a) => ({ id: `dza${a.id}`, name: a.name, sub: 'Artist', poster: a.picture_xl || a.picture_big, query: a.name })),
    });
    return settle([shelf(0, 'Top albums right now', 'The most played albums this week'), artists(), ...DEEZER_GENRES.map(([g, n]) => shelf(g, n, 'Top albums'))]);
  });
}

// ---- Audiobooks: Apple's chart, then popular books by subject (the audiobook usually exists too) ----
const OL_COVER = (id) => (id ? `https://covers.openlibrary.org/b/id/${id}-L.jpg` : null);
const work = (w) => ({ id: `ol${w.key}`, name: w.title, sub: (w.author_name || w.authors?.map((a) => a.name) || [])[0] || '', poster: OL_COVER(w.cover_i || w.cover_id), query: `${w.title} ${(w.author_name || w.authors?.map((a) => a.name) || [])[0] || ''}`.trim() });
const SUBJECTS = [['fantasy', 'Fantasy'], ['thriller', 'Thrillers'], ['romance', 'Romance'], ['science_fiction', 'Science fiction'], ['mystery_and_detective_stories', 'Mystery'], ['self-help', 'Self-help'], ['biography', 'Biography'], ['young_adult_fiction', 'Young adult'], ['history', 'History'], ['horror', 'Horror']];
const subject = (s, title, note, any = false) => async () => ({
  key: `s${s}`, title, note,
  items: uniq(((await get(`https://openlibrary.org/subjects/${s}.json?limit=40${any ? '' : '&published_in=2005-2026'}`)).works || []).filter((w) => w.cover_id).map(work)).slice(0, 24),
});
async function audiobooks() {
  return keep('audiobooks', 6 * 3600e3, async () => {
    const apple = async () => ({
      key: 'apple', title: 'Top audiobooks right now', note: 'Apple Books chart',
      items: ((await get('https://rss.applemarketingtools.com/api/v2/us/audio-books/top/50/audio-books.json')).feed?.results || [])
        .map((x) => ({ id: `ap${x.id}`, name: x.name, sub: x.artistName, poster: x.artworkUrl100?.replace(/\d+x\d+bb/, '600x600bb'), query: `${x.name} ${x.artistName || ''}`.trim() })),
    });
    return settle([apple(), ...SUBJECTS.slice(0, 7).map(([s, n]) => subject(s, n, 'Popular to listen to')())]);
  });
}

// ---- Books: what's trending on Open Library, subjects, and manga/manhwa/manhua from AniList ----
const ANILIST = `query ($c: CountryCode, $s: [MediaSort], $f: [MediaFormat], $g: [String], $st: MediaStatus) { Page(perPage: 30) { media(type: MANGA, countryOfOrigin: $c, sort: $s, format_in: $f, genre_in: $g, status: $st, isAdult: false) {
  id title { english romaji } coverImage { extraLarge large } staff(perPage: 1, sort: RELEVANCE) { nodes { name { full } } } } } }`;
// AniList answers about 30 requests a minute, so its calls wait in line
let aniLine = Promise.resolve();
const aniGet = (body) => { const run = aniLine.then(() => get('https://graphql.anilist.co', { method: 'POST', body, timeout: 20000 })); aniLine = run.catch(() => {}).then(() => new Promise((r) => setTimeout(r, 700))); return run; };
const comics = (key, title, note, vars) => async () => {
  const d = await aniGet(JSON.stringify({ query: ANILIST, variables: vars }));
  return {
    key, title, note,
    items: (d.data?.Page?.media || []).map((m) => {
      const name = m.title.english || m.title.romaji;
      return { id: `al${m.id}`, name, sub: m.staff?.nodes?.[0]?.name?.full || '', poster: m.coverImage.extraLarge || m.coverImage.large, query: name };
    }),
  };
};
async function books() {
  return keep('books', 6 * 3600e3, async () => {
    const trending = async () => ({
      key: 'trending', title: 'Trending this week', note: 'What readers are picking up',
      items: uniq(((await get('https://openlibrary.org/trending/weekly.json?limit=40')).works || []).filter((w) => w.cover_i).map(work)).slice(0, 24),
    });
    return settle([
      trending(),
      comics('manhwa', 'Trending manhwa', 'Korean comics and webtoons', { c: 'KR', s: ['TRENDING_DESC'] })(),
      comics('manga', 'Trending manga', 'Japanese comics', { c: 'JP', s: ['TRENDING_DESC'], f: ['MANGA'] })(),
      comics('novels', 'Light novels', 'From Japan and Korea', { s: ['POPULARITY_DESC'], f: ['NOVEL'] })(),
      comics('manhua', 'Manhua', 'Chinese comics', { c: 'CN', s: ['TRENDING_DESC'] })(),
      ...SUBJECTS.map(([s, n]) => subject(s, n, 'Popular')()),
    ]);
  });
}

// ---- Games: Steam's store shelves, plus SteamSpy for what's actually being played, by genre ----
const game = (id, name, extra = {}) => ({
  id: `st${id}`, name: String(name).replace(/[™®©]/g, '').trim(), poster: `${STEAM_ART}/${id}/library_600x900.jpg`, wide: `${STEAM_ART}/${id}/header.jpg`,
  hero: `${STEAM_ART}/${id}/library_hero.jpg`, query: String(name).replace(/[™®©:]/g, ' ').replace(/\s+/g, ' ').trim(), ...extra,
});
// SteamSpy asks for about one request a second, so its calls wait in line
let spyLine = Promise.resolve();
const spyGet = (url) => { const run = spyLine.then(() => get(url, { timeout: 30000 })); spyLine = run.catch(() => {}).then(() => new Promise((r) => setTimeout(r, 1200))); return run; };
const spy = (req, key, title, note, n = 30) => async () => {
  const d = await spyGet(`https://steamspy.com/api.php?${req}`);
  const list = Object.values(d).filter((x) => x?.name && !notAGame.test(x.name)).sort((a, b) => (b.ccu || 0) - (a.ccu || 0)).slice(0, n);
  return { key, title, note, items: list.map((x) => game(x.appid, x.name)) };
};
const GENRES = [['Action', 'Action'], ['RPG', 'Role-playing'], ['Strategy', 'Strategy'], ['Adventure', 'Adventure'], ['Simulation', 'Simulation'], ['Indie', 'Indie hits'], ['Racing', 'Racing'], ['Sports', 'Sports']];
async function games() {
  return keep('games', 3 * 3600e3, async () => {
    const store = async () => {
      const j = await get('https://store.steampowered.com/api/featuredcategories?cc=ca&l=english', { timeout: 15000 });
      const pick = (k, title, note) => ({ key: k, title, note, items: uniq((j[k]?.items || []).filter((x) => x.type === 0 && x.name && !notAGame.test(x.name)).map((x) => game(x.id, x.name, { discount: x.discount_percent || 0, wide: x.large_capsule_image || x.header_image }))) });
      return [pick('top_sellers', 'Top sellers', 'What PC players are buying this week'), pick('new_releases', 'New on PC', 'Just released'), pick('specials', 'On sale', 'Cheaper right now'), pick('coming_soon', 'Coming soon', 'Worth watching for')];
    };
    const [s, ...rest] = await Promise.allSettled([store(), spy('request=top100in2weeks', 'played', 'Most played right now', 'Busiest games on Steam the last two weeks')(),
      spy('request=top100forever', 'loved', 'All-time favourites', 'The most-owned games', 24)(), ...GENRES.map(([g, n]) => spy(`request=genre&genre=${encodeURIComponent(g)}`, `g${g}`, n, 'Popular now', 24)())]);
    const storeShelves = s.status === 'fulfilled' ? s.value : [];
    const others = rest.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    // Most played leads (it's games people actually play), then the store, then genres
    return [...others.filter((x) => x.key === 'played'), ...storeShelves, ...others.filter((x) => x.key !== 'played')].filter((x) => x.items.length);
  });
}

// ---- Category pages: what a chip (Manga, Focus, Switch...) opens, a page of shelves for that category ----
// Music: Deezer searches and genre charts
const dzSearch = (q, title, note) => async () => ({ key: `q${q}`, title, note, items: uniq(((await get(`https://api.deezer.com/search/album?q=${encodeURIComponent(q)}&limit=30`)).data || []).map(album)) });
const dzChart = (g, title, note) => async () => ({ key: `g${g}`, title, note, items: uniq(((await get(`https://api.deezer.com/chart/${g}/albums?limit=30`)).data || []).map(album)) });
const MUSIC_TOPICS = {
  focus: [dzSearch('lofi', 'Lo-fi beats', 'To work and study to'), dzSearch('ambient', 'Ambient', 'Calm, wordless'), dzSearch('study piano', 'Piano to focus to'), dzSearch('deep focus', 'Deep focus'), dzSearch('instrumental', 'Instrumental'), dzSearch('chillhop', 'Chillhop')],
  energy: [dzChart(113, 'Dance chart', 'Top albums'), dzSearch('workout', 'Workout'), dzSearch('edm', 'EDM'), dzChart(152, 'Rock chart', 'Top albums'), dzChart(116, 'Hip-hop chart', 'Top albums'), dzSearch('phonk', 'Phonk'), dzSearch('drum and bass', 'Drum and bass')],
  chill: [dzSearch('chill', 'Chill'), dzSearch('jazz', 'Jazz'), dzSearch('soul', 'Soul'), dzChart(165, 'R&B chart', 'Top albums'), dzSearch('acoustic', 'Acoustic'), dzSearch('bossa nova', 'Bossa nova'), dzChart(85, 'Alternative chart', 'Top albums')],
  classic: [dzChart(98, 'Classical chart', 'Top albums'), ...['Bach', 'Mozart', 'Beethoven', 'Chopin', 'Debussy', 'Max Richter', 'Ludovico Einaudi'].map((n) => dzSearch(n, n))],
  scores: [dzChart(173, 'Film and game scores chart', 'Top albums'), ...['Hans Zimmer', 'John Williams', 'Ludwig Göransson', 'Ramin Djawadi', 'Howard Shore'].map((n) => dzSearch(n, n)), dzSearch('video game soundtrack', 'Game soundtracks')],
  anime: [dzSearch('anime opening', 'Anime openings'), dzSearch('anime soundtrack', 'Anime soundtracks'), ...['Hiroyuki Sawano', 'Joe Hisaishi', 'Yoko Kanno', 'YOASOBI', 'LiSA', 'Kenshi Yonezu'].map((n) => dzSearch(n, n)), dzChart(16, 'K-pop and Asian chart', 'Top albums')],
};

// Audiobooks: Apple's audiobook search, by topic
const unab = (t) => String(t || '').replace(/\s*\((un)?abridged\)\s*/i, ' ').trim();
const itunes = (term, title, note) => async () => ({
  key: `i${term}`, title, note,
  items: uniq(((await get(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=audiobook&limit=40&country=CA`)).results || [])
    .filter((x) => x.collectionName && x.artworkUrl100)
    .map((x) => ({ id: `it${x.collectionId}`, name: unab(x.collectionName), sub: x.artistName, poster: x.artworkUrl100.replace(/\d+x\d+bb/, '600x600bb'), query: `${unab(x.collectionName)} ${x.artistName || ''}`.trim() }))).slice(0, 30),
});
const AUDIO_TOPICS = {
  escape: [itunes('fantasy', 'Fantasy'), itunes('epic fantasy', 'Epic fantasy'), itunes('romantasy', 'Romantasy'), itunes('Brandon Sanderson', 'Brandon Sanderson'), itunes('dragons', 'Dragons'), subject('fantasy', 'Popular fantasy books', 'Open Library')],
  grow: [itunes('self help', 'Self-help'), itunes('habits', 'Habits'), itunes('productivity', 'Productivity'), itunes('psychology', 'Psychology'), itunes('personal finance', 'Money'), itunes('mindfulness', 'Mindfulness')],
  future: [itunes('science fiction', 'Science fiction'), itunes('space opera', 'Space opera'), itunes('dystopian', 'Dystopian'), itunes('Andy Weir', 'Andy Weir'), itunes('cyberpunk', 'Cyberpunk')],
  thrill: [itunes('thriller', 'Thrillers'), itunes('mystery', 'Mystery'), itunes('psychological thriller', 'Psychological thrillers'), itunes('crime fiction', 'Crime'), itunes('detective', 'Detectives')],
  lives: [itunes('biography', 'Biography'), itunes('memoir', 'Memoir'), itunes('autobiography', 'In their own words'), itunes('history', 'History'), itunes('true story', 'True stories')],
};

// Books: Open Library subjects and AniList
const series = (c, f, label) => [
  comics(`${label}t`, `Trending ${label}`, 'Right now', { c, f, s: ['TRENDING_DESC'] }),
  comics(`${label}p`, `Most popular ${label}`, 'All time', { c, f, s: ['POPULARITY_DESC'] }),
  comics(`${label}s`, `Highest rated ${label}`, 'By readers', { c, f, s: ['SCORE_DESC'] }),
  comics(`${label}d`, 'Finished series', 'Read it start to end', { c, f, s: ['POPULARITY_DESC'], st: 'FINISHED' }),
  ...['Action', 'Fantasy', 'Romance', 'Comedy', 'Drama', 'Horror'].map((g) => comics(`${label}${g}`, g, label, { c, f, g: [g], s: ['POPULARITY_DESC'] })),
];
const BOOK_TOPICS = {
  novels: [subject('literary_fiction', 'Literary fiction', 'Popular'), subject('romance', 'Romance', 'Popular'), subject('thriller', 'Thrillers', 'Popular'), subject('fantasy', 'Fantasy', 'Popular'), subject('science_fiction', 'Science fiction', 'Popular'), subject('historical_fiction', 'Historical fiction', 'Popular'), subject('mystery_and_detective_stories', 'Mystery', 'Popular'), subject('young_adult_fiction', 'Young adult', 'Popular')],
  manga: series('JP', ['MANGA'], 'manga'),
  manhwa: series('KR', undefined, 'manhwa'),
  lightnovel: series(undefined, ['NOVEL'], 'light novels'),
  learn: [subject('self-help', 'Self-help', 'Popular'), subject('business', 'Business', 'Popular'), subject('psychology', 'Psychology', 'Popular'), subject('science', 'Science', 'Popular'), subject('history', 'History', 'Popular'), subject('personal_finance', 'Money', 'Popular'), subject('programming', 'Programming', 'Popular'), subject('philosophy', 'Philosophy', 'Popular')],
  classics: [subject('classic_literature', 'Classic literature', 'The canon', true), subject('classics', 'Classics', 'Still read today', true), subject('gothic_fiction', 'Gothic', 'Classics', true), subject('poetry', 'Poetry', 'Classics', true), subject('philosophy', 'Philosophy', 'Classics', true), subject('plays', 'Plays', 'Classics', true)],
};

// Games: Steam and SteamSpy, GOG's catalog, and console classics with box art from Wikipedia
const gog = (q, title, note, keep_ = () => true) => async () => {
  const d = await get(`https://catalog.gog.com/v1/catalog?limit=100&productType=in:game&countryCode=CA&locale=en-US&currencyCode=CAD&${q}`, { timeout: 15000 });
  const fix = (u) => (u ? u.replace(/\.(png|jpg)$/, '_product_tile_256_2x.$1') : null);
  return {
    key: `gog${q}`, title, note,
    items: uniq((d.products || []).filter((p) => p.title && !notAGame.test(p.title) && keep_(p)).map((p) => {
      const name = p.title.replace(/[™®©]/g, '').trim();
      return { id: `gog${p.id}`, name, sub: p.genres?.[0]?.name || '', poster: p.coverVertical || null, wide: p.coverHorizontal || fix(p.logo), query: `${name.replace(/[:]/g, ' ').replace(/\s+/g, ' ')} GOG` };
    })).slice(0, 30),
  };
};
const wiki = async (title) => keep(`wk:${title}`, 30 * 864e5, async () => {
  const d = await get(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`);
  const name = (d.titles?.normalized || d.title || title).replace(/\s*\((\d{4} )?video game\)$/, '');
  return { id: `wk${d.pageid}`, name, sub: (String(d.description || '').match(/^(\d{4})/) || [])[1] || '', poster: d.originalimage?.source || d.thumbnail?.source || null, query: name.replace(/[:]/g, ' ').replace(/\s+/g, ' ') };
});
const picks = (key, title, note, list) => async () => ({ key, title, note, items: (await Promise.allSettled(list.map(wiki))).flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])) });
const SWITCH = ['Mario Kart 8 Deluxe', 'The Legend of Zelda: Tears of the Kingdom', 'The Legend of Zelda: Breath of the Wild', 'Super Mario Odyssey', 'Animal Crossing: New Horizons', 'Super Smash Bros. Ultimate', 'Super Mario Bros. Wonder', 'Pokémon Scarlet and Violet', 'Splatoon 3', 'Metroid Dread', 'Kirby and the Forgotten Land', "Luigi's Mansion 3", 'Xenoblade Chronicles 3', 'Fire Emblem: Three Houses', 'Pokémon Legends: Arceus', 'Super Mario Party Jamboree', 'Hollow Knight', 'Stardew Valley'];
const SWITCH2 = ['Mario Kart World', 'Donkey Kong Bananza', 'Pokémon Legends: Z-A', 'Kirby Air Riders', 'Metroid Prime 4: Beyond', 'Hyrule Warriors: Age of Imprisonment', 'Hollow Knight: Silksong'];
const PLAYSTATION = ['God of War Ragnarök', "Marvel's Spider-Man 2", 'Ghost of Tsushima', 'Ghost of Yōtei', 'The Last of Us Part II', 'Astro Bot', 'Horizon Forbidden West', 'Gran Turismo 7', 'Ratchet & Clank: Rift Apart', 'Death Stranding 2: On the Beach', 'Returnal', 'Stellar Blade', 'Final Fantasy VII Rebirth', 'Elden Ring'];
const XBOX = ['Halo Infinite', 'Forza Horizon 5', 'Starfield (video game)', 'Gears 5', 'Indiana Jones and the Great Circle', 'Microsoft Flight Simulator 2024', 'Hi-Fi Rush', 'Sea of Thieves', 'Avowed', 'South of Midnight', 'Clair Obscur: Expedition 33'];
const RETRO = ['Super Mario World', 'The Legend of Zelda: Ocarina of Time', 'Super Metroid', 'Chrono Trigger', 'Final Fantasy VII', 'Metal Gear Solid (1998 video game)', 'Castlevania: Symphony of the Night', 'GoldenEye 007 (1997 video game)', 'Sonic the Hedgehog 2', 'Street Fighter II', 'Pokémon Red and Blue', 'Super Mario 64', 'Crash Bandicoot (video game)', 'Resident Evil 2', 'The Legend of Zelda: A Link to the Past', 'Donkey Kong Country (video game)', 'Spyro the Dragon (video game)', 'Tony Hawk\'s Pro Skater 2'];
const RETRO_PC = ['Doom (1993 video game)', 'Half-Life (video game)', 'StarCraft (video game)', 'Diablo (video game)', 'Age of Empires II', 'Fallout (video game)', 'Baldur\'s Gate (video game)', 'Deus Ex (video game)', 'Thief: The Dark Project', 'Command & Conquer: Red Alert', 'Quake (video game)', 'SimCity 2000'];
const steamShelves = async (keys) => {
  const j = await get('https://store.steampowered.com/api/featuredcategories?cc=ca&l=english', { timeout: 15000 });
  const names = { top_sellers: ['Top sellers', 'What PC players are buying this week'], new_releases: ['New on PC', 'Just released'], specials: ['On sale', 'Cheaper right now'], coming_soon: ['Coming soon', 'Worth watching for'] };
  return keys.map((k) => ({ key: k, title: names[k][0], note: names[k][1], items: uniq((j[k]?.items || []).filter((x) => x.type === 0 && x.name && !notAGame.test(x.name)).map((x) => game(x.id, x.name, { discount: x.discount_percent || 0, wide: x.large_capsule_image || x.header_image }))) }));
};
const steam = (keys) => async () => steamShelves(keys);
const old = (p) => Number(String(p.releaseDate || '').slice(0, 4)) < 2006;
const GAME_TOPICS = {
  latest: [steam(['new_releases', 'top_sellers', 'coming_soon']), spy('request=top100in2weeks', 'played', 'Most played right now', 'Busiest games on Steam the last two weeks')],
  repacks: [spy('request=top100forever', 'loved', 'Big games, smaller downloads', 'Popular games repackers compress', 30), spy('request=genre&genre=Action', 'gAction', 'Action', 'Popular now', 24), spy('request=genre&genre=RPG', 'gRPG', 'Role-playing', 'Popular now', 24), spy('request=genre&genre=Adventure', 'gAdventure', 'Adventure', 'Popular now', 24), steam(['top_sellers'])],
  gog: [gog('order=desc:trending', 'Trending on GOG', 'DRM-free, no launcher'), gog('order=desc:trending&discounted=eq:true', 'On sale on GOG'), gog('order=desc:trending&genres=in:rpg', 'Role-playing', 'DRM-free'), gog('order=desc:trending&genres=in:strategy', 'Strategy', 'DRM-free'), gog('order=desc:trending&genres=in:adventure', 'Adventure', 'DRM-free'), gog('order=desc:trending&genres=in:shooter', 'Shooters', 'DRM-free'), gog('order=desc:trending', 'Good old games', 'Released before 2006', old)],
  console: [picks('ps', 'PlayStation', 'The big PS5 games', PLAYSTATION), picks('xbox', 'Xbox', 'Xbox Series hits', XBOX), picks('sw', 'Nintendo Switch', 'Best sellers', SWITCH), picks('sw2', 'Switch 2', 'New on Nintendo\'s latest', SWITCH2)],
  switch: [picks('sw2', 'Switch 2', 'New on Nintendo\'s latest', SWITCH2), picks('sw', 'Switch best sellers', 'The ones everyone owns', SWITCH)],
  retro: [picks('retro', 'Console classics', 'SNES, N64, PlayStation and more', RETRO), picks('retropc', 'PC classics', 'The 90s and early 2000s', RETRO_PC), gog('order=desc:trending', 'Good old games on GOG', 'Released before 2006', old)],
};

const TOPICS = { music: MUSIC_TOPICS, audiobooks: AUDIO_TOPICS, books: BOOK_TOPICS, games: GAME_TOPICS };
export async function topic(kind, id) {
  const jobs = TOPICS[kind]?.[id];
  if (!jobs) throw Object.assign(new Error('No suggestions for that.'), { status: 404 });
  return keep(`t:${kind}:${id}`, 6 * 3600e3, async () => {
    const got = (await Promise.allSettled(jobs.map((j) => j()))).flatMap((r) => (r.status === 'fulfilled' ? [r.value].flat() : []));
    const out = got.filter((s) => s.items?.length);
    if (!out.length) throw new Error('No suggestion source answered.');
    return out;
  });
}

export async function shelves(kind) {
  const fn = { music, audiobooks, books, games }[kind];
  if (!fn) throw Object.assign(new Error('No suggestions for that.'), { status: 404 });
  return fn();
}

// ---- Type-ahead: a few likely titles while you type ----
async function suggestOne(kind, q) {
  const e = encodeURIComponent(q);
  if (kind === 'music') {
    const [al, ar] = await Promise.allSettled([get(`https://api.deezer.com/search/album?q=${e}&limit=5`, { timeout: 5000 }), get(`https://api.deezer.com/search/artist?q=${e}&limit=3`, { timeout: 5000 })]);
    return [...(ar.value?.data || []).map((a) => ({ name: a.name, sub: 'Artist', art: a.picture_medium, query: a.name, round: true })),
      ...(al.value?.data || []).map((a) => ({ name: a.title, sub: a.artist?.name || 'Album', art: a.cover_medium, query: `${a.artist?.name || ''} ${a.title}`.trim() }))];
  }
  if (kind === 'audiobooks') {
    const d = await get(`https://itunes.apple.com/search?term=${e}&media=audiobook&limit=7`, { timeout: 5000 });
    return (d.results || []).map((x) => ({ name: x.collectionName, sub: x.artistName, art: x.artworkUrl100, query: `${x.collectionName} ${x.artistName || ''}`.replace(/\(unabridged\)/i, '').trim() }));
  }
  if (kind === 'books') {
    const [ol, al] = await Promise.allSettled([
      get(`https://openlibrary.org/search.json?q=${e}&limit=5&fields=key,title,author_name,cover_i`, { timeout: 5000 }),
      get('https://graphql.anilist.co', { method: 'POST', timeout: 5000, body: JSON.stringify({ query: 'query ($q: String) { Page(perPage: 3) { media(type: MANGA, search: $q, isAdult: false) { title { english romaji } countryOfOrigin format coverImage { medium } } } }', variables: { q } }) }),
    ]);
    const kindOf = (m) => (m.format === 'NOVEL' ? 'Light novel' : m.countryOfOrigin === 'KR' ? 'Manhwa' : m.countryOfOrigin === 'CN' ? 'Manhua' : 'Manga');
    return [...(al.value?.data?.Page?.media || []).map((m) => ({ name: m.title.english || m.title.romaji, sub: kindOf(m), art: m.coverImage.medium, query: m.title.english || m.title.romaji })),
      ...(ol.value?.docs || []).map((w) => ({ name: w.title, sub: w.author_name?.[0] || 'Book', art: w.cover_i ? `https://covers.openlibrary.org/b/id/${w.cover_i}-S.jpg` : null, query: `${w.title} ${w.author_name?.[0] || ''}`.trim() }))];
  }
  if (kind === 'games') {
    const d = await get(`https://store.steampowered.com/api/storesearch/?term=${e}&l=english&cc=CA`, { timeout: 5000 });
    return (d.items || []).filter((x) => !notAGame.test(x.name)).slice(0, 7).map((x) => ({ name: x.name.replace(/[™®©]/g, ''), sub: 'PC game', art: x.tiny_image, query: x.name.replace(/[™®©:]/g, ' ').replace(/\s+/g, ' ').trim() }));
  }
  return [];
}
export async function suggest(kind, q) {
  q = String(q || '').trim().slice(0, 80);
  if (q.length < 2) return [];
  const key = `sg:${kind}:${q.toLowerCase()}`;
  return keep(key, 10 * 60e3, async () => {
    const seen = new Set();
    return (await suggestOne(kind, q).catch(() => [])).filter((x) => x.name && !seen.has(x.name.toLowerCase()) && seen.add(x.name.toLowerCase())).slice(0, 8);
  });
}
// Old answers are dropped now and then so type-ahead doesn't grow forever
setInterval(() => { for (const [k, v] of memo) if (k.startsWith('sg:') && Date.now() - v.at > 10 * 60e3) memo.delete(k); }, 15 * 60e3).unref();
