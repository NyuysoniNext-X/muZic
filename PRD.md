# muZic — Product Requirements Document

**Product:** muZic — the local-first music player
**Owner:** NyuysoniTechHub · LeeDev
**Version:** 1.1 · December 2026
**Status:** Implemented (self-hosted) · Vercel-ready via remote downloader

---

## 0. Manifesto

Streaming taught us to rent our own taste. muZic hands it back.

Every track you import becomes yours — a file on your disk, a blob in your pocket, a memory the algorithm can't touch. No account. No feed. No "customers who liked this also…" following you around. Just a player that respects the strange, specific, deeply personal shape of your library.

muZic is not a smaller Spotify. It is a different species: a **jukebox for the sovereign listener**. It treats your music the way a vinyl collector treats crates — everything filed, everything yours, nothing leased.

---

## 1. The Problem, Reframed

- Streaming services rent you your own taste back to you, one skip at a time.
- Downloaded music rots in folders named `New Folder (47)`.
- "Free" players monetize your attention; muZic monetizes nothing — it asks for nothing.
- Mobile listening shouldn't require surrendering your library to someone else's cloud.

## 2. Target Listeners

| Persona | Who they are | What muZic gives them |
|---|---|---|
| **The Archivist** | Self-hoster with a `~/Music` folder they tend like a garden | Auto-scanned library, metadata sidecars, zero maintenance |
| **The Nomad** | Phone-only listener on café wifi | IndexedDB vault — downloads live on the device, playable offline |
| **The Skeptic** | Privacy-conscious, anti-account | No login exists. There is literally nothing to log into |
| **The Restorer** | Has a hard drive of old rips and wants them *listened to* | Folder scan + search across everything, old formats welcome |

## 3. Design Pillars

1. **Ownership is the feature.** Every screen answers "where does my music live?" honestly.
2. **Calm by default, alive on demand.** The UI sits quiet until music plays — then it breathes.
3. **Local-first is a constraint, not a limitation.** Constraints produce better design.
4. **One accent, infinite mood.** Brand purple `#8b5cf6` is the only voice; track tones provide the color.
5. **Nothing hidden.** Storage location, file paths, and sync status are always visible.

## 4. Signature Features — "The muZic Touches"

These are the details that make muZic feel like itself:

### 4.1 The Library (storage model)
- **Device Library** — IndexedDB store (`muzic-device`) holding audio blobs + metadata per track. Survives reloads, works offline, private to the browser profile.
- **The Shelf** — server folder `~/Music/Muzic` for self-hosters; scanned with `.info.json` sidecars.
- **Honest handoff** — imports land in device storage on capable devices; the Shelf is the fallback. The UI always says which one is holding your music.

### 4.2 Mood Engine *(the now-playing soul)*
- **Tone Fields** — each track carries a generated accent color (`pickTone`) that tints the player chrome, progress glow, and EQ bars. Your library literally colors itself.
- **Now Playing Canvas** — blurred cover-art backdrop + accent bloom behind the theater view (Spotify Canvas energy, but generated locally from your files — no video pipeline required).
- **EQ Bars** — the little equalizer animation beside the current track pulses only while audio actually plays.

### 4.3 The Listening Room *(playback)*
- Full transport: play/pause, prev/next with 4-second restart rule, seek, volume, mute — all keyboard-addressable (Space, ←/→, M, S, F).
- **Repeat states that make sense**: off → all → one, Spotify's exact semantics.
- **Queue ghosting** — the up-next order is always the visible track order; shuffle picks without losing your place.
- **Graceful rot** — a missing/corrupt file toasts honestly and refreshes the library instead of silently dying.

### 4.4 Import Ritual
- Paste a URL → watch it become a track. Search → Import is two taps.
- **Duplicate ward** — the same source URL can never enter the library twice.
- yt-dlp local mode for self-hosters; remote API mode for the cloud-deployed.

### 4.5 Playlist Import — *whole crates, not singles*
- **Playlist URLs download entire lists** — paste a YouTube/YouTube-Music/SoundCloud playlist link and muZic pulls every track, not just the first one. (Today: `--no-playlist` grabs a single video; this changes that.)
- **The crate becomes a playlist** — after import, tracks are filed into a named playlist matching the source (title, cover, track order preserved) instead of scattering loose into the library.
- **Progress honesty** — playlist imports are long jobs; the UI shows per-track progress, skips duplicates already in the library, and survives interruption (finished tracks stay, resume picks up where it stopped).
- **Format control** — audio-only by default; video+audio option per playlist where the source supports it.
- **Remote mode** — playlist expansion happens against the remote API when configured; each entry downloads through the same proxy → device-storage pipeline.

### 4.6 Library Literacy
- Search across title/artist/album instantly.
- Favorites persist across sessions (localStorage for Shelf tracks, device record for device tracks).
- Stats that matter: track count, total bytes, favorites — no fake "minutes streamed" theater.

## 5. Spotify-Parity Layer (the expected quirks)

Listeners' muscle memory, respected:

- **Liked Songs** — first-class smart view over favorites
- **Playlists** — create/rename/delete/reorder playlists stored locally (IndexedDB device-side, JSON server-side); playlist detail view with Play-all; **playlist URLs import as playlists** (§4.5) *(persistence roadmap, import specced)*
- **Queue panel** — visible up-next, play-next, reorder *(roadmap)*
- **Recently Played** — resume where you left off *(roadmap)*
- **Wrapped** — honest local stats: minutes, top artists, top tracks *(roadmap)*
- **Daily Mixes** — auto-rotations seeded from favorites + recents *(roadmap)*
- **Search tabs** — Songs / Videos / Playlists *(roadmap)*
- **Lyrics panel** — when metadata carries them *(roadmap)*

## 6. Video: muZic on the Big Screen

Music videos deserve more than a letterboxed afterthought:

- **Import both ways** — audio-only (`bestaudio`) or video+audio (`bestvideo`+`bestaudio` merge) via yt-dlp format selection
- **Theater Mode** — player expands to a large video surface over the ambient Canvas backdrop
- **Mini Player** — collapse to the bar, keep listening while browsing
- **Background audio** — switch a video to audio-only without stopping playback
- **Subtitles** — `.vtt` sidecars when the source provides them
- **Quota honesty** — video is heavy; the UI warns when device storage runs low instead of failing mid-import

## 7. Platform & Modes

| Mode | How it runs | Storage | Downloader |
|---|---|---|---|
| **Self-hosted** | `npm run dev` / `npm start` on your machine | `~/Music/Muzic` + IndexedDB | Local yt-dlp |
| **Vercel** | Serverless deploy | IndexedDB only | Remote API (`DOWNLOADER_API_URL`) |
| **LAN party** | Phone browser → PC server on same wifi | Device storage + server folder | Local yt-dlp on host |

## 8. Non-Functional Requirements

- **Performance** — fault-isolated folder scans, lazy metadata caching, blob-URL hygiene, range-request streaming, no re-render storms
- **Security** — filename allowlists, URL validation, `execFile` only (no shell), zero `dangerouslySetInnerHTML`
- **Privacy** — nothing leaves the device except the download request itself; no accounts exist to breach
- **Accessibility** — semantic HTML, aria-live toasts, focus-visible rings, reduced-motion respect
- **Responsive** — 320px phones through 4K desktops; bottom-tab nav on mobile, sidebar on desktop

## 9. Architecture

```
┌─ Browser ─────────────────────────────────────────┐
│ PlayerApp.tsx   — playback, library, import, nav  │
│ deviceStore.ts  — IndexedDB store (blobs+meta)    │
│ <audio>/<video> — one media element, no leaks     │
└──────────────────────┬───────────────────────────┘
                       │ fetch
┌─ Next.js API ─────────▼───────────────────────────┐
│ /api/library    scan ~/Music/Muzic + sidecars     │
│ /api/audio/[n]  range streaming, name allowlist   │
│ /api/import     yt-dlp local | remote API         │
│ /api/search     ytsearch | remote /search         │
│ /api/proxy-audio stream remote media URLs         │
│ /api/tracks/[id] info / delete                    │
│ /api/health     storage + downloader status       │
└───────────────────────────────────────────────────┘
```

**Stack:** Next.js 16.4.6 · React 19 · TypeScript · Tailwind v4 · yt-dlp or remote REST

## 10. Configuration

| Variable | Purpose |
|---|---|
| `DOWNLOADER_API_URL` | Remote downloader base → enables cloud mode |
| `DOWNLOADER_API_KEY` | Provider key (optional) |
| `YTDLP_PYTHON` | Python binary for local yt-dlp |

## 11. Known Quirks & Honesty Clause

- yt-dlp/import needs network + a working downloader (local or remote)
- Device storage is finite — browsers cap IndexedDB; the UI surfaces size honestly
- Playlist entities persist in IndexedDB (device) — `/api/playlists` stubs remain until the server-side mirror lands
- Playlist imports are bounded by downloader patience — very large lists (500+ tracks) may need chunked/resumable jobs on serverless
- Events/settings endpoints remain stubs awaiting their roadmap turn
- Serverless timeouts can interrupt very long video imports
- YouTube may bot-check depending on the downloader's IP reputation

## 12. Success Metrics

- URL → playable track in under 30 seconds
- 500-track libraries scroll at 60fps
- A user can describe where every byte of their music lives
- The app is useful with JavaScript frameworks' defaults turned off — it only needs fetch, IndexedDB, and `<audio>`

## 13. Roadmap — "Side A / Side B"

**Side A (soon):** playlist persistence + playlist-URL import (§4.5) · listening history & Wrapped · queue panel · video theater mode · Daily Mixes

**Side B (later):** PWA install + offline shell · folder watcher auto-import · equalizer · lyrics · collaborative "blend" mixes between two local libraries
