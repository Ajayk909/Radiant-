// Audio languages and subtitles, read from a release name ("iTA-ENG", "Hindi.Tamil.Telugu", "RU.UA", "Dual-Audio").
// When a name says nothing, the usual answer is given and marked as a guess: English, or Japanese for anime.
const L = [
  ['English', /^(eng|english|en)$/], ['Hindi', /^(hin|hindi)$/], ['Tamil', /^(tam|tamil)$/], ['Telugu', /^(tel|telugu)$/],
  ['Malayalam', /^(mal|malayalam)$/], ['Kannada', /^(kan|kannada)$/], ['Bengali', /^(ben|bengali|bangla)$/], ['Marathi', /^(mar|marathi)$/],
  ['Punjabi', /^punjabi$/], ['Urdu', /^urdu$/],
  ['Italian', /^(ita|italian|italiano)$/], ['French', /^(fre|fra|french|truefrench|vff|vfq|vf2|vfi)$/], ['German', /^(ger|german|deu|deutsch)$/],
  ['Spanish', /^(spa|spanish|esp|espanol|castellano|castilian)$/], ['Spanish (Latin America)', /^(lat|latin|latino)$/],
  ['Portuguese', /^(por|portuguese|dublado|ptbr|pt)$/], ['Russian', /^(rus|russian|ru)$/], ['Ukrainian', /^(ukr|ukrainian|ua)$/],
  ['Polish', /^(pol|polish|pl)$/], ['Czech', /^(cze|ces|czech)$/], ['Hungarian', /^(hun|hungarian)$/], ['Greek', /^(gre|greek)$/],
  ['Turkish', /^(tur|turkish)$/], ['Arabic', /^(ara|arabic)$/], ['Hebrew', /^(heb|hebrew)$/], ['Persian', /^(per|persian|farsi)$/],
  ['Dutch', /^(dut|dutch|nld|nl)$/], ['Swedish', /^(swe|swedish)$/], ['Norwegian', /^(nor|norwegian)$/], ['Danish', /^(dan|danish)$/],
  ['Finnish', /^(fin|finnish)$/], ['Romanian', /^(rum|ron|romanian)$/],
  ['Japanese', /^(jap|japanese|jpn|jp)$/], ['Korean', /^(kor|korean|kr)$/], ['Chinese', /^(chi|chinese|mandarin|chs|cht|cantonese|zh)$/],
  ['Thai', /^thai$/], ['Vietnamese', /^(vie|vietnamese)$/], ['Indonesian', /^indonesian$/],
];
const NAME = (w) => L.find(([, re]) => re.test(w))?.[0];
// A track's language code (eng, hin, jpn, pt-BR…) as a name; unknown codes are shown as they are
export const langName = (code) => { if (!code) return null; const c = String(code).toLowerCase().split(/[-_]/)[0]; return NAME(c) || ({ zho: 'Chinese', fra: 'French', deu: 'German', nld: 'Dutch', ces: 'Czech', ron: 'Romanian', ell: 'Greek', fas: 'Persian', may: 'Malay', msa: 'Malay', ind: 'Indonesian', tha: 'Thai', ben: 'Bengali', ukr: 'Ukrainian' })[c] || c.toUpperCase(); };
// Real tracks (read from the file) in the same shape as a guess from the name
export function langsFromTracks(t) {
  const uniq = (xs) => [...new Set(xs.filter(Boolean))];
  const audio = uniq(t.audio.map((a) => langName(a.lang))), subs = uniq(t.subs.filter((x) => !x.forced).map((x) => langName(x.lang)));
  return { audio, subs: subs.length ? subs : t.subs.length ? ['Yes'] : [], multi: audio.length > 1, more: false, guess: false, real: true };
}
// Subtitle phrases come out first, so "Eng-Subs" isn't read as English audio
const SUBS = /\b(?:e-?subs?|eng-?subs?|engsubs?|english[\s.-]?subs?|subbed|hardsub\w*|softsub\w*|multi-?subs?|vostfr|subs?[\s.-]+((?:[a-z]{2,3}[\s.-]?)+))\b/gi;

export function langsOf(title, { anime = false } = {}) {
  let t = String(title || '');
  const subs = new Set();
  t = t.replace(SUBS, (m, list) => {
    const lower = m.toLowerCase();
    if (/vostfr/.test(lower)) subs.add('French');
    else if (/multi/.test(lower)) subs.add('Several languages');
    else if (list) for (const w of list.toLowerCase().split(/[\s.-]+/)) { const n = NAME(w); if (n) subs.add(n); }
    else if (/e-?sub|eng|english/.test(lower)) subs.add('English');
    else subs.add('Yes');
    return ' ';
  });
  const dual = /\bdual[\s.-]?audio\b|\bdual\b/i.test(t), multi = /\bmulti(?:lang|-?audio)?\b/i.test(t);
  const words = t.replace(/[\[\](){}]/g, ' ').split(/[^A-Za-z0-9]+/).filter(Boolean);
  // Skip the title itself: language tags come after the year, season or resolution
  const start = words.findIndex((w, i) => i > 0 && /^(?:19|20)\d\d$|^S\d{1,2}(E\d+)?$|^\d{3,4}p$/i.test(w));
  const audio = [];
  for (const w of (start > 0 ? words.slice(start) : words.slice(1))) { const n = NAME(w.toLowerCase()); if (n && !audio.includes(n)) audio.push(n); }
  let guess = false;
  if (dual && anime) { for (const n of ['Japanese', 'English']) if (!audio.includes(n)) audio.push(n); }
  if (!audio.length && !multi && !dual) { audio.push(anime ? 'Japanese' : 'English'); guess = true; }
  return { audio, multi: multi || dual || audio.length > 1, more: (multi || dual) && audio.length < 2, guess, subs: [...subs].filter((x) => x !== 'Yes').concat(subs.has('Yes') && subs.size === 1 ? ['Yes'] : []) };
}
