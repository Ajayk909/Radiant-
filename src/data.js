// Streams and moods. Video moods map to TMDB genre ids ("|" = any of); `keywords` narrows a stream (210024 = anime).
// The four `primary` streams lead everywhere; the rest sit one step back.
export const STREAMS = [
  { id: 'movies', name: 'Movies', tagline: 'Cinema, tonight.', kind: 'video', type: 'movie', discover: 'movies', primary: true,
    moods: [
      { id: 'popular', name: 'Popular now', note: 'What everyone is watching' },
      { id: 'feelgood', name: 'Feel-good', note: 'Light, warm, easy', genre: '35|10751|10402' },
      { id: 'adrenaline', name: 'Adrenaline', note: 'Fast and loud', genre: '28|12|53' },
      { id: 'mind', name: 'Mind-bending', note: 'Big ideas, twists', genre: '878|9648' },
      { id: 'heart', name: 'Heartfelt', note: 'Love and life', genre: '10749|18' },
      { id: 'dark', name: 'After dark', note: 'Tense and scary', genre: '27|53' },
      { id: 'animated', name: 'Animated', note: 'Drawn worlds', genre: '16' },
      { id: 'true', name: 'True stories', note: 'Real people, real events', genre: '99|36' },
    ] },
  { id: 'music', name: 'Music', tagline: 'Sound for the moment.', kind: 'indexer', primary: true, lidarr: true,
    moods: [
      { id: 'focus', name: 'Focus', note: 'Lo-fi, ambient', query: 'lofi' },
      { id: 'energy', name: 'Energy', note: 'Workout, EDM', query: 'workout' },
      { id: 'chill', name: 'Chill', note: 'Jazz, soul', query: 'jazz' },
      { id: 'classic', name: 'Classical', note: 'Orchestral', query: 'classical' },
      { id: 'scores', name: 'Film scores', note: 'Soundtracks', query: 'soundtrack' },
      { id: 'anime', name: 'Anime', note: 'OST and openings', query: 'anime ost' },
    ] },
  { id: 'anime', name: 'Anime', tagline: 'Series, films and the ones everyone talks about.', kind: 'video', type: 'tv', discover: 'tv', keywords: '210024', primary: true, anime: true,
    moods: [
      { id: 'popular', name: 'Popular now', note: 'Trending series' },
      { id: 'action', name: 'Action', note: 'Fights, quests, rivals', genre: '10759' },
      { id: 'fantasy', name: 'Other worlds', note: 'Isekai, magic, sci-fi', genre: '10765' },
      { id: 'comedy', name: 'Slice of life', note: 'Warm and funny', genre: '35' },
      { id: 'drama', name: 'Drama', note: 'Bring tissues', genre: '18' },
      { id: 'mystery', name: 'Mystery', note: 'Who, why, how', genre: '9648' },
      { id: 'films', name: 'Films', note: 'Anime movies', type: 'movie', discover: 'movies', genre: '16' },
    ] },
  { id: 'games', name: 'Games', tagline: 'PC and console, checked before you play.', kind: 'indexer', primary: true, games: true,
    moods: [
      { id: 'latest', name: 'Latest on PC', note: 'Newest releases', query: '', cats: 'pc' },
      { id: 'repacks', name: 'Repacks', note: 'Smaller downloads', query: 'repack', cats: 'pc' },
      { id: 'gog', name: 'DRM-free', note: 'GOG releases', query: 'GOG', cats: 'pc' },
      { id: 'console', name: 'Console', note: 'Switch, PlayStation, Xbox', query: '', cats: 'console' },
      { id: 'switch', name: 'Nintendo Switch', note: 'NSP and XCI', query: 'NSW', cats: 'console' },
      { id: 'retro', name: 'Retro', note: 'Classics', query: 'retro' },
    ] },
  { id: 'tv', name: 'Shows', tagline: 'One more episode.', kind: 'video', type: 'tv', discover: 'tv',
    moods: [
      { id: 'popular', name: 'Popular now', note: 'Trending series' },
      { id: 'feelgood', name: 'Feel-good', note: 'Comfort viewing', genre: '35|10751' },
      { id: 'adrenaline', name: 'Adrenaline', note: 'Action and adventure', genre: '10759' },
      { id: 'mind', name: 'Mind-bending', note: 'Sci-fi and fantasy', genre: '10765|9648' },
      { id: 'drama', name: 'Prestige drama', note: 'Slow-burn, serious', genre: '18' },
      { id: 'dark', name: 'Crime and mystery', note: 'Who did it?', genre: '80|9648' },
      { id: 'animated', name: 'Animated', note: 'Anime and more', genre: '16' },
      { id: 'true', name: 'Docuseries', note: 'Real stories', genre: '99' },
    ] },
  { id: 'audiobooks', name: 'Audiobooks', tagline: 'Stories, read aloud.', kind: 'indexer',
    moods: [
      { id: 'escape', name: 'Escape', note: 'Fantasy worlds', query: 'fantasy' },
      { id: 'grow', name: 'Grow', note: 'Self-improvement', query: 'self help' },
      { id: 'future', name: 'Future', note: 'Science fiction', query: 'science fiction' },
      { id: 'thrill', name: 'Thrill', note: 'Mystery, thriller', query: 'thriller' },
      { id: 'lives', name: 'Lives', note: 'Biography', query: 'biography' },
    ] },
  { id: 'books', name: 'Books', tagline: 'Pages worth turning.', kind: 'indexer',
    moods: [
      { id: 'novels', name: 'Novels', note: 'Literary fiction', query: 'novel' },
      { id: 'manga', name: 'Manga', note: 'Volumes and series', query: 'manga' },
      { id: 'manhwa', name: 'Manhwa', note: 'Korean comics and webtoons', query: 'manhwa' },
      { id: 'lightnovel', name: 'Light novels', note: 'Japanese and Korean novels', query: 'light novel' },
      { id: 'learn', name: 'Learn', note: 'Non-fiction', query: 'guide' },
      { id: 'classics', name: 'Classics', note: 'The canon', query: 'classics' },
    ] },
];
export const streamById = (id) => STREAMS.find((s) => s.id === id);
export const PRIMARY = STREAMS.filter((s) => s.primary), SECONDARY = STREAMS.filter((s) => !s.primary);

// TMDB genre ids, for the Noir hero's "action, thriller" line (movie and TV ids together)
export const GENRES = { 28: 'action', 12: 'adventure', 16: 'animation', 35: 'comedy', 80: 'crime', 99: 'documentary', 18: 'drama', 10751: 'family', 14: 'fantasy', 36: 'history',
  27: 'horror', 10402: 'music', 9648: 'mystery', 10749: 'romance', 878: 'sci-fi', 53: 'thriller', 10752: 'war', 37: 'western', 10759: 'action', 10765: 'sci-fi', 10768: 'war', 10762: 'kids', 10764: 'reality', 10767: 'talk', 10766: 'soap', 10763: 'news' };
