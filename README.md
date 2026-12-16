# Radiant

One app over the Media Stack: choose a stream (Movies, Shows, Music, Audiobooks, Books) and a mood, then browse, request or download. Downloads, Library and Services pages included.

- **Movies / Shows**: discovery and search through Seerr. "Get it automatically" files a Seerr request (Radarr/Sonarr download it). "Browse releases" searches Prowlarr and sends your pick to qBittorrent.
- **Music / Audiobooks / Books**: search your indexers through Prowlarr by mood or keyword, then send to qBittorrent (categories `music`, `audiobooks`, `books`).
- **Downloads**: live qBittorrent queue with pause and resume. **Library**: Radarr and Sonarr collections. **Services**: health of every app.
- Password-protected. API keys stay on the server.

## Install (in D:\media-stack)
1. Put this folder at `D:\media-stack\radiant`.
2. Copy your GIF to `radiant\public\icon.gif`. The build makes the app icons from its first frame. The GIF itself plays animated inside the app.
3. Copy `radiant.env.example` to `radiant.env` and fill it in.
4. Add the service from `compose.radiant.yml` to the stack, then run `docker compose up -d --build radiant`.
5. Open http://localhost:3000. In Edge, use ⋯ → Apps → **Install this site as an app**; in Chrome, use the install icon in the address bar. That gives Radiant its own window, a Start-menu entry and a taskbar icon.

Preview without the stack: `npm install && npm run build && MOCK=1 npm start`.
