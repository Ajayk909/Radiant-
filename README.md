# Radiant

One app over the Media Stack: find it, get it, play it, delete it. Home shows what's trending, what's ready to watch, what's arriving and shelves by mood.

- **Movies and Shows**: discovery and search through Seerr. "Get it for me" files a Seerr request, and Radarr or Sonarr fetches it. "Browse releases" searches your indexers through Prowlarr and sends your pick to qBittorrent.
- **Music, Audiobooks, Books**: searches your indexers through Prowlarr by mood or keyword, then sends to qBittorrent (categories `music`, `audiobooks`, `books`).
- **Play** from Downloads, My library or any title: Radiant asks which player to use and can remember it. Radiant's own player, Plex and Jellyfin work everywhere; VLC, mpv and the other players on your PC show up when Radiant runs in the Media Stack desktop app.
- **Delete** from the same places. Radiant lists what will go (the library file and the download, which are two names for one file) and then removes both from the PC.
- **Audio player** for your music and audiobooks, with three visuals that follow the beat, a queue, speed, and audiobooks that continue where you stopped.
- **Downloads**: the live qBittorrent queue with pause and resume, and a warning when the drive is too small for what's left.
- **My library**: your movies, shows, music and audiobooks.
- **Search** from anywhere with Ctrl+K.
- **Settings**: light, dark or match Windows, four colours, glass, poster size, home rows, your usual player, speed limits, large Remux files on or off, storage, the opening, updates, and a map of every app behind Radiant.
- Password-protected. API keys stay on the server and never reach the browser.

## Install (in D:\media-stack)
1. Put this folder at `D:\media-stack\radiant`.
2. Optional: `scripts\make-icons.js` cuts the logo and app icons from `scripts\logo-source.png`. `public\icon.gif` is your picture in Settings.
3. Copy `radiant.env.example` to `radiant.env` and fill it in.
4. Add the service and the `radiant_data` volume from `compose.radiant.yml` to the stack (your media folder is mounted read-only, for playing), then run `docker compose up -d --build radiant`.
5. Open http://localhost:3000. In Edge, use ⋯ → Apps → **Install this site as an app**; in Chrome, use the install icon in the address bar.

## Updates
Every push to `main` runs `.github/workflows/release.yml`, which builds Radiant and publishes it as release `v2.1.<run number>`. Radiant checks for a new release every six hours. Install it from the notice or from Settings, or turn on **Update automatically**.

An update is downloaded, checked against its SHA-256 and test-started before anything is switched. If the new version then fails to start, Radiant goes back to the previous one and skips the bad one from then on. Radiant has no access to Docker: updates are kept in the `radiant_data` volume, next to the version built into the image, and the newest working one runs.

- `UPDATE_REPO` in `radiant.env` points updates at another GitHub repository (`owner/name`).
- To go back to the version in the image, remove the volume: `docker compose rm -sf radiant`, then `docker volume rm media-stack_radiant_data`, then `docker compose up -d radiant`.
- An image you build yourself has the version in `package.json` (2.1.0), so an installed update still wins over it. Raise that version or remove the volume to run your own build.

## Develop
Preview with sample data and no stack: `npm install`, `npm run build`, then `MOCK=1 npm start` (PowerShell: `$env:MOCK=1; npm start`).
