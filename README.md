# Radiant

One app over your whole media stack: find it, get it, play it, delete it. Home shows what's trending, what's ready to watch, what's arriving and shelves by mood.

- **Movies and Shows**: discovery and search through Seerr. "Get it for me" files a Seerr request, and Radarr or Sonarr fetches it. "Browse releases" searches your indexers through Prowlarr and sends your pick to qBittorrent.
- **Movies, Music, Anime and Games** lead the app; Shows, Audiobooks and Books sit under **More**.
- **Anime**: TMDB's anime catalog through Seerr. Series go to Sonarr with its anime profile and folder (`/data/media/anime`), films to Radarr.
- **Music**: find releases through your indexers, **Get it automatically** (Lidarr follows the artist or album and keeps it complete), and **My library** (what Lidarr manages, with a link to Navidrome).
- **Games**: search PC or console releases by mood. Each result gets a trust label: *Low trust* for very few seeders, sizes too small for a game, program-like or keygen names; known repack groups are marked and listed first. Finished games land in `D:\data\media\games` and are scanned by Microsoft Defender (see below).
- **Audiobooks, Books**: searches your indexers through Prowlarr by mood or keyword, then sends to qBittorrent (categories `audiobooks`, `books`).
- **Indexers** (Settings > Downloads > Indexers): **Find the best indexers for me** tries every public English torrent site in Prowlarr's own catalog, times real searches for each category, and keeps the best four or so per category, tagged `radiant-auto`. Indexers you added yourself are searched for comparison but never changed. Every night the picks are re-tested; three failed nights turn one off and the next best is added. Private and semi-private sites are listed under **Needs an account** and are never added for you. History is in `/data/indexers.json`.
- **Safety**: a VPN warning on Indexers, Downloads, Games and every list of releases, and one confirmation per session before downloading without it. Movies, music and anime never download programs (`.exe .scr .bat .cmd .lnk .vbs .ps1 .msi`; Radiant skips those files in qBittorrent and Cleanuparr blocks them). Every grab checks that the release fits with 10 GB to spare.
- **Notifications** (Settings > Notifications): Radiant, Radarr, Sonarr, Lidarr and Seerr send alerts through ntfy on this PC. The page shows the address to add in the ntfy phone app, and recent alerts.
- **Play** from Downloads, My library or any title: Radiant asks which player to use and can remember it. Radiant's own player, Plex and Jellyfin work everywhere; VLC, mpv and the other players on your PC show up when Radiant runs in its Windows desktop app.
- **Delete** from the same places. Radiant lists what will go (the library file and the download, which are two names for one file) and then removes both from the PC.
- **Audio player** for your music and audiobooks, with three visuals that follow the beat, a queue, speed, and audiobooks that continue where you stopped.
- **Downloads**: the live qBittorrent queue with pause and resume, a warning when the drive is too small for what's left, and what Cleanuparr removed (stalled, very slow or fake) and why.
- **Subtitles** from Bazarr show in each title you have. **Recently watched** and **Most watched** on Home come from Tautulli.
- **TV and keyboard**: arrow keys move between controls.
- **My library**: your movies, shows, music and audiobooks.
- **Search** from anywhere with Ctrl+K.
- **Settings**: light, dark or match Windows, four colours, glass, poster size, home rows, your usual player, speed limits, large Remux files on or off, storage, the opening, updates, and a map of every app behind Radiant.
- Password-protected. API keys stay on the server and never reach the browser.

## Install (in D:\radiant-stack)
1. Put this folder at `D:\radiant-stack\radiant`.
2. Optional: `scripts\make-icons.js` cuts the logo and app icons from `scripts\logo-source.png`. `public\icon.gif` is your picture in Settings.
3. Copy `radiant.env.example` to `radiant.env` and fill it in.
4. Add the service and the `radiant_data` volume from `compose.radiant.yml` to the stack (your media folder is mounted read-only, for playing), then run `docker compose up -d --build radiant`.
5. Open http://localhost:3000. In Edge, use ⋯ → Apps → **Install this site as an app**; in Chrome, use the install icon in the address bar.

## Game virus scan (Windows)
Radiant runs in Docker and can't start Defender itself. When a game finishes, it writes a small request to `D:\radiant-stack\scanner\queue`. The scheduled task **Radiant - Game virus scan** (installed by `scanner\install-task.ps1`, runs every 2 minutes as you, not as SYSTEM) scans only folders inside `D:\data\media\games` or `D:\data\torrents\games` with `MpCmdRun.exe -Scan -ScanType 3`, and writes the result to `scanner\results`. To scan by hand: `"%ProgramFiles%\Windows Defender\MpCmdRun.exe" -Scan -ScanType 3 -File "D:\data\media\games\<game>"`.

## Updates
Every push to `main` runs `.github/workflows/release.yml`, which builds Radiant and publishes it as release `v2.4.<run number>`. Radiant checks for a new release every six hours. Install it from the notice or from Settings, or turn on **Update automatically**.

An update is downloaded, checked against its SHA-256 and test-started before anything is switched. If the new version then fails to start, Radiant goes back to the previous one and skips the bad one from then on. Radiant has no access to Docker: updates are kept in the `radiant_data` volume, next to the version built into the image, and the newest working one runs.

- `UPDATE_REPO` in `radiant.env` points updates at another GitHub repository (`owner/name`).
- To go back to the version in the image, remove the volume: `docker compose rm -sf radiant`, then `docker volume rm radiant-stack_radiant_data`, then `docker compose up -d radiant`.
- An image you build yourself has the version in `package.json` (2.3.0), so an installed update still wins over it. Raise that version or remove the volume to run your own build.

## Develop
Preview with sample data and no stack: `npm install`, `npm run build`, then `MOCK=1 npm start` (PowerShell: `$env:MOCK=1; npm start`).
