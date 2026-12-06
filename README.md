# muZic

A local-first music player by **NyuysoniTechHub · LeeDev**.

Import music from any yt-dlp-supported URL (YouTube, SoundCloud, Bandcamp, …), store it on your own device or server folder, and listen — no account, no cloud, no database.

## Features

- **yt-dlp import** — paste a URL or search; yt-dlp selects an actual audio file, keeps its metadata sidecars, and stores the track plus raw metadata locally.
- **Responsive PWA** — installable from Android Chrome and usable in desktop/mobile browsers; dynamic viewport and safe-area support.
- **Native mobile app** — an Expo Android/iOS companion lives in [`Mobile/`](./Mobile/README.md), with private device storage and native background playback.
- **Device storage** — imported tracks are verified in IndexedDB, with persistent-storage permission requested where supported; they remain on the device across sessions.
- **Server library** — audio files in the server's music folder (`~/Music/Muzic`) are scanned automatically with `.info.json` metadata sidecars.
- **Full player** — play/pause, seek, volume, mute, shuffle, repeat off/all/one, previous/next and favorites.
- **Listening room** — selecting a track opens an artwork-led player with a reorderable up-next queue. Time-synced lyrics follow playback, and clicking a line seeks to it; LRCLIB is queried when no synced lyrics are embedded.
- **Listening history** — recently played tracks, queue and playback position persist in this browser; resume the last session at its saved position.
- **Wrapped and Daily Mixes** — local listening minutes, top artists/tracks, and daily-rotating mixes built from favorites and recent plays.
- **Tabbed import search** — search songs, music videos, and playlists saved in your library.
- **Responsive layout** — sidebar on desktop, bottom tab navigation on mobile; works from 320px up.
- **Offline-friendly playback** — local files and device-stored blobs can play without streaming. Optional lyric lookup sends track metadata to LRCLIB.

## Stack

- Next.js 16 (App Router, Turbopack) + React 19 + TypeScript
- Tailwind CSS v4
- Expo + React Native companion app in `Mobile/`
- `yt-dlp` (Python module) for search, metadata and downloads
- IndexedDB for per-device track storage

## Requirements

- Node.js 20+
- Python with `yt-dlp` installed for import/search (or a remote downloader API; see below). Set `YTDLP_PYTHON` to the interpreter path if `yt-dlp` is not installed for the default `python` command.
- A writable music folder (defaults to `~/Music/Muzic`) — only used in local mode
- An internet connection for optional automatic lyrics lookup; LRCLIB does not require an API key.

## Getting started

```bash
npm install
npm run dev      # http://localhost:3000
```

Production:

```bash
npm run build
npm start
```

Other scripts: `npm run lint`, `npm run typecheck`.

## Native mobile app

The Expo app is maintained separately in `Mobile/`. It imports audio files from the phone into private app storage, so its library is independent of the browser and server-folder libraries.

```bash
cd Mobile
npm install
npm start
```

See [`Mobile/README.md`](./Mobile/README.md) for native build notes and supported features.

## Remote downloader mode (e.g. Vercel)

For serverless deployments where Python/yt-dlp and a persistent music folder aren't available, point the app at a hosted yt-dlp REST API:

```bash
DOWNLOADER_API_URL=https://your-instance.example.com   # base URL of the API
DOWNLOADER_API_KEY=optional-key                         # if the instance requires one
```

When `DOWNLOADER_API_URL` is set:

- `/api/search` calls `GET {API}/search?q=...`
- `/api/import` calls `POST {API}/download` (falls back to `GET /download?url=`), polls task-style responses, then fetches metadata via `/info` or `/video/info`
- Nothing is written to the server folder; the audio stream is proxied through `GET /api/proxy-audio?u=...` and stored in the browser's IndexedDB
- `ytdlpVersion()` reports `remote-api`, so import/search work without local yt-dlp

The response parser tolerates common wrapper shapes (`results`/`entries`/`data` lists, `url`/`download_url`/`task_id` fields). If your instance uses a different contract, the normalizers in `src/lib/ytdlp.ts` (`remoteSearch`, `remoteInfo`, `remoteDownload`) are the place to adjust.

## How storage works

- **Server folder** (`~/Music/Muzic`): each yt-dlp import stores the audio beside `<name>.info.json`; descriptions and annotation XML are retained when yt-dlp provides them. The JSON sidecar contains yt-dlp's complete metadata and is loaded with the library.
- **Device storage (IndexedDB)**: the audio Blob and complete metadata JSON are verified locally before the temporary server audio and sidecars are removed. Storage persistence is requested where supported; browser data can still be cleared or evicted.

Favorites and volume are kept in browser `localStorage`. Delete tracks you no longer need from the Folder view; keep a separate backup for important music.

LRCLIB lookup runs only when no time-synced lyrics are embedded; its title, artist, album, and duration are sent to the API. If the exact track signature misses, the app searches by title and accepts a result only when normalized artist/title and (when provided) duration match. Fetched text stays in memory for the current player session and is not written to track metadata, IndexedDB, or `localStorage`. LRCLIB's API is openly accessible, but its API documentation does not specify a separate content license for returned lyrics; confirm your rights before redistribution or persistent caching.

## Install on Android

Serve the app over HTTPS, open it in Android Chrome, then use the browser menu's **Install app** or **Add to Home screen** option. The PWA manifest and 192px/512px icons enable standalone launch; downloads are stored in that browser profile's IndexedDB, not as visible files in Android's Downloads folder.

## Project structure

```
src/
  app/            Next.js routes (page, API endpoints, layout, loading, icon)
    api/          audio streaming, library, import, search, tracks, etc.
  components/     PlayerApp (main UI), Icons
  lib/            localLibrary (server folder scan), deviceStore (IndexedDB),
                  ytdlp (yt-dlp wrapper), format helpers
scripts/          gen-covers.mjs (cover art generator)
public/covers/    bundled cover images
Mobile/           Expo + React Native Android/iOS app
```

## API routes

| Route | Purpose |
| --- | --- |
| `GET /api/library` | Merged library payload (server-folder tracks) |
| `GET /api/audio/[name]` | Streams an audio file with HTTP range support |
| `POST /api/import` | Downloads a URL via yt-dlp into the music folder |
| `GET /api/search?q=` | yt-dlp `ytsearch` results |
| `GET/DELETE /api/tracks/[id]` | Track metadata / delete |
| `GET/DELETE /api/downloads/[id]` | Download record / delete |
| `POST /api/events`, `GET /api/events` | Listening events (reserved) |
| `GET/PATCH /api/settings` | Player settings (reserved) |
| `GET /api/health` | Storage + yt-dlp status |
| `POST /api/open-folder` | Opens the music folder in the OS file manager |

## Known limitations

- Import/search require `yt-dlp` on the server and outbound network access.
- Browser storage (IndexedDB) quotas vary by platform; very large libraries may not fit on mobile.
- Server-folder tracks rely on files staying in `~/Music/Muzic`; moving them externally is reflected on next scan.
- Playlists API is a stub — playlists are not yet persisted.
- Vercel/serverless deployments can build and serve the UI, but yt-dlp, the music folder and IndexedDB persistence are designed for self-hosting on a machine with a persistent disk.

## License

Private project — NyuysoniTechHub.
