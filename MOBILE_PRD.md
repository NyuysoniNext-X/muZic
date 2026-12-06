# muZic Mobile App — Product Requirements Document

**Product:** muZic — Local-first music player
**Platform:** Android and iOS
**Document type:** Mobile product specification
**Status:** Proposed
**Owner:** NyuysoniTechHub · LeeDev
**Version:** 1.0
**Source baseline:** Existing Next.js/PWA muZic web application

---

## 1. Executive Summary

muZic is a private, local-first music player for listeners who own or download their music and do not want an account, streaming subscription, advertising feed, or cloud library.

The mobile app lets users import or download supported audio sources, keep tracks in private device storage, build playlists and favorites, play music in the background, browse listening history, and view synchronized lyrics. It must work as a complete player without requiring a server or account.

The current codebase establishes the core product behavior:

- Merged local and server/device libraries
- yt-dlp URL import and search
- Device/IndexedDB audio storage
- Full playback controls
- Favorites and playlists
- Queue ordering and play-next behavior
- Resume and listening history
- Daily mixes
- Lyrics from metadata or LRCLIB
- PWA install support

The mobile application is the native or Expo implementation of this experience, optimized for touch, small screens, offline use, background playback, device notifications, and platform audio controls.

## 2. Product Vision

**Vision:** Make owned music feel as easy to browse and listen to as a major streaming app, without requiring anyone else to host or inspect it.

**Brand promise:** “Your music, on your terms.”

**Experience principles:**

1. Ownership must be obvious; the app always identifies whether a track is on-device or available through a connected server.
2. Playback must never depend on network availability.
3. Import jobs must be understandable and resumable.
4. Common actions require minimal tapping and no account.
5. Personal activity remains on-device.
6. The interface is calm while idle and expressive while playing.
7. Native platform conventions take priority over desktop-era patterns.

## 3. Target Users

### 3.1 Primary persona: The Nomad

- Uses Android or iOS
- Downloads or imports music for offline listening
- Wants files and metadata kept private
- Frequently loses or has unreliable connectivity
- Needs background playback and lock-screen controls

### 3.2 Secondary persona: The Archivist

- Maintains a large personal collection
- Imports music and separate metadata
- Needs search, albums, artists, playlists, and file/status information
- May run muZic on a home server or own music-hosting machine

### 3.3 Secondary persona: The Privacy Skeptic

- Avoids accounts and cross-device tracking
- Accepts no advertising or behavioral telemetry
- Wants local backups and a transparent storage breakdown

## 4. Supported Platforms

| Platform | Minimum target | Distribution |
|---|---|---|
| Android | Android 9/API 28 or newer | Google Play/internal alpha, sideload build |
| iOS | iOS 16 or newer | TestFlight/App Store |

Recommended implementation: Expo/React Native using an existing Expo companion app in `Mobile/` as the package baseline. If the Expo app is not present in a release, it must be created rather than represented as implemented.

## 5. Modes of Operation

### 5.1 Standalone device mode — MVP

- Library, imports, and playlists live in app-private storage.
- Audio remains playable with airplane mode enabled.
- No account or server is required.
- A downloader service or a connected server may provide imports, but downloaded files are retained on the device.

### 5.2 Connected server mode — optional MVP enhancement

- The app reads a user-configured muZic server.
- Server-folder tracks appear alongside device tracks.
- Audio requests use range streaming.
- The app can download a server track for offline use.
- Server availability is independent of the local library.

### 5.3 PWA mode — compatible web baseline

- The existing browser implementation remains installable on Android.
- iOS Safari behavior remains subject to browser storage and background-audio limitations.
- Native mobile development should add reliable background audio and private-file storage; it must not replace PWA behavior unless the PWA is explicitly deprecated.

## 6. MVP Scope

### 6.1 Core library

MUST:

- Merge imported and server-backed tracks without duplicate IDs.
- Sort tracks alphabetically and support title, artist, and album search.
- Show title, artist, album, duration, size, cover, favorites state, and storage origin.
- Support a track-detail or track-action sheet.
- Support delete, favorite, play now, play next, add to queue, and add to playlist actions.
- Gracefully handle missing or corrupt files.
- Estimate app storage usage and warn near platform limits.

SHOULD:

- Browse by Songs, Artists, Albums, and Favorites.
- Display library statistics: track count, storage usage, and favorite count.
- Support multi-select for bulk favorite, playlist, download, and delete actions.

### 6.2 Import

MUST:

- Accept a valid HTTP/HTTPS URL.
- Use yt-dlp-compatible search and download backends.
- Detect playlists and offer to import the complete playlist.
- Display import progress, current item, and failures.
- Prevent duplicate source URLs.
- Preserve a finished subset if a playlist import is interrupted.
- Store a playlist name, source URL, cover, and track order.
- Work in remote/server mode and local downloader mode.
- Verify that an audio blob is readable before creating a library record.
- Clearly identify storage location during and after import.

SHOULD:

- Support playlist import cancellation and retry.
- Support audio-only/video source selection where source and device constraints allow.
- Share target URLs from other apps.
- Support user-selected default audio format.
- Keep a persistent import history.

MUST NOT:

- Execute shell commands for URLs or filenames.
- Expose server credentials or raw provider errors in user-visible text.
- Silently overwrite an existing track.

### 6.3 Playback

MUST:

- Play, pause, seek, previous, next, and stop.
- Implement shuffle and repeat states: off, all, and one.
- Use the previous 4-second rule: if past 4 seconds, restart; otherwise move to the previous track.
- Persist the active track, position, queue, and volume.
- Restore the last session at a saved position.
- Support background playback.
- Display native lock-screen/car-control metadata and controls.
- Support headphones, Bluetooth, interruptions, and audio-route changes.
- Continue across app suspension and screen lock.
- Avoid duplicate playback or leaked audio sessions.
- Automatically advance at track end according to repeat behavior.

SHOULD:

- Support AirPlay/external route UI on iOS and Android cast-compatible routes where available.
- Support sleep timer.
- Support gapless playback or fast gapless handoff where the audio backend allows it.
- Expose playback speed and crossfade only after explicit user opt-in.

### 6.4 Queue

MUST:

- Add tracks to play next.
- Reorder up-next tracks.
- Remove tracks from the queue.
- Clear the queue.
- Preserve the selected track order while browsing.
- Play an entire library or playlist in queue context.

SHOULD:

- Swipe actions for play next, remove, and move.
- Deep-link queue changes from track action sheets.

### 6.5 Listening room

MUST:

- Provide a dedicated full-screen player.
- Show square artwork, title, artist, album, progress, and transport controls.
- Derive an accent tone from the track or cover.
- Include a compact queue and lyrics sheet/tab.
- Minimize artwork and controls into a bottom mini-player outside the full player.
- Support collapsed swipe-down and expanded swipe-up.

SHOULD:

- Animate EQ or playback indicators only when audio is actively playing.
- Respect reduced-motion settings.
- Allow the artwork backdrop to fill the full screen safely.

### 6.6 Favorites

MUST:

- Toggle favorites from the library, now-playing view, playlist, and track action sheet.
- Persist favorite state locally.
- Provide a Favorites smart view.
- Keep favorite state after app restart.

### 6.7 Playlists

MUST:

- Create, rename, and delete playlists.
- Add and remove tracks.
- Reorder tracks.
- Preserve track order.
- Play all playlist tracks.
- Import a playlist URL as a playlist.
- Persist playlist entities in private app storage.
- Display a clear importing/ready state.

SHOULD:

- Allow cover selection or generated mosaic art.
- Add playlist sorting and descriptions.
- Support drag ordering and long-press selection.

### 6.8 Lyrics

MUST:

- Prefer embedded lyrics metadata.
- Parse supported time-synchronized lyric formats.
- Highlight and scroll the active synced lyric.
- Seeking by tapping a lyric is expected.
- Fetch unsynced or synced lyrics from LRCLIB only when metadata does not contain usable lyrics.
- Send only track title, artist, album, and duration for optional lookup.
- Handle loading, not-found, instrumental, and rate-limit states.
- Retry failed metadata lookups explicitly.

SHOULD:

- Offer a lyric font-size setting.
- Explain that LRCLIB lookup is optional and network-dependent.

### 6.9 Listening history and insights

MUST:

- Record listening duration and recency locally.
- Restore queue and playback position.
- Show recently played tracks.
- Generate Daily Mixes from favorites and recent tracks.
- Show honest local listening statistics.

SHOULD:

- Provide a compact “Wrapped” summary with listening minutes, top tracks, and top artists.
- Add date ranges and export/delete controls.
- Enforce a maximum event count or retention window.

## 7. Navigation and Information Architecture

### 7.1 Mobile bottom tabs

Five primary destinations:

1. **Home/Library**
2. **Search/Import**
3. **Favorites**
4. **Playlists**
5. **Settings**

The existing web/sidebar labels **Folder** and **Downloads** should become storage and local-files surfaces inside Library or Settings on mobile.

### 7.2 Persistent mini-player

A persistent bottom bar appears whenever a track is active:

- Artwork
- Title and artist
- Play/pause
- Tap to open Listening Room
- Optional next-track action

The mini-player sits above the bottom tab bar and must respect safe-area insets.

### 7.3 Listening Room

Primary sections:

- Art and metadata
- Progress/seek
- Transport
- Queue
- Lyrics
- Additional actions

On small screens, queue and lyrics are bottom sheets or tabs instead of two side-by-side panels.

## 8. User Flows

### 8.1 First launch

1. Display value proposition.
2. Explain private device storage.
3. Request storage/persistent-access permissions only when required.
4. Offer import by URL or local file.
5. If no library exists, show an empty state with import and demo-style setup actions.
6. Do not force account creation.

### 8.2 Import a track

1. User pastes a URL or chooses a search result.
2. App validates the URL.
3. App confirms audio/video type when needed.
4. Import starts and shows progress.
5. On success, app stores/validates the file and metadata.
6. App opens the result or presents a success action.
7. Failure includes a concise reason and retry action.

### 8.3 Import a playlist

1. User imports a playlist URL.
2. App previews playlist name, cover, and track count.
3. Import starts with current item and overall progress.
4. Duplicates are identified and skipped.
5. Completed tracks remain available if the user exits or import fails.
6. Completed playlist status is `ready`; partial status is `partial`.

### 8.4 Resume and background listening

1. App opens to the last active track and position.
2. Playback does not start unexpectedly.
3. User chooses Resume.
4. Existing queue and active repeat/shuffle settings restore.
5. Background playback and lock-screen controls become active.

### 8.5 Offline listening

1. All device-backed tracks remain available.
2. Server-backed tracks appear if they are cached.
3. Network-only tracks show a download or unavailable state.
4. Search, lyrics, and imports may require connectivity.

## 9. Visual and Interaction Requirements

### 9.1 Theme

- Dark base: `#08090C`
- Panel: `#0F1117`
- Brand accent: `#8B5CF6`
- Secondary violet: `#9B7BFF`
- Coral/error accent: `#FF8A5B`
- Track tone colors are generated locally and may tint artwork treatment, progress, and EQ.

### 9.2 Typography

- Native system font
- Clear 17–22 px titles
- 13–15 px body copy
- Minimum 11 px metadata; 12 px is preferred
- Use tabular numerals for time and byte values

### 9.3 Touch targets

- Minimum 44 × 44 dp/pt for primary actions
- Minimum 32 × 32 for compact secondary actions if sufficient spacing exists
- Preserve swipe and long-press affordances
- Provide haptic feedback for important confirmation and reorder actions

### 9.4 States

Required states:

- Loading
- Empty
- Error
- Offline
- Partial import
- Missing file
- Low storage
- Permission denied
- No lyrics
- Instrumental
- Retry/rate limited

### 9.5 Accessibility

- VoiceOver and TalkBack labels for every control
- Dynamic type support
- Correct focus order
- Respect reduce motion
- No color-only status indicators
- Minimum contrast compliance
- Seek controls usable by assistive technology
- Minimize time-only notifications

## 10. Storage Architecture

### 10.1 Device storage

- Store metadata and audio records in an app-private database or secure native storage equivalent.
- Existing web storage uses IndexedDB and is acceptable for PWA mode.
- Native app storage must support reliable migration from PWA where technically feasible.
- Request persistent storage only when needed.
- Never expose private app storage to an unrelated app unless the user explicitly exports it.

### 10.2 Server storage

- Server tracks may live in `~/Music/Muzic`.
- Metadata sidecars remain supported:
  - `.info.json`
  - `.description`
  - `.annotations.xml`
- Server tracks require range streaming or an explicit offline download copy.

### 10.3 State persistence

Persist locally:

- Favorites
- Volume
- Shuffle and repeat
- Active track and position
- Queue
- Playlists
- Listening history
- Import records
- Last storage location

Do not persist LRCLIB response text as permanent track metadata unless the user explicitly enables caching.

## 11. Native Platform Integrations

### 11.1 Android

- Foreground media service
- Notification controls
- MediaSession metadata
- Audio focus handling
- Bluetooth/headset control
- Android 13 notification permission prompt only when needed
- Scoped storage/private app directory
- Share target/intents

### 11.2 iOS

- AVAudioSession and background modes
- MPNowPlayingInfoCenter
- RemoteCommandCenter controls
- Audio-route and interruption handling
- App files private to sandbox
- Share extension or share URL handling
- TestFlight-safe device and storage behavior

## 12. Security and Privacy

### 12.1 Privacy requirements

- No account is required.
- No advertising identifier or user tracking SDK in MVP.
- Listening history and favorites stay on-device.
- Server URLs remain private to the app.
- Optional LRCLIB requests include only track metadata.
- No analytics collection until explicit opt-in.

### 12.2 Security requirements

- Validate all URLs and use HTTP/HTTPS only.
- Limit URL length.
- Use allowlisted audio/container extensions.
- Never construct shell commands.
- Sanitize filenames and sidecar paths.
- Prevent path traversal.
- Encrypt credentials or provider keys in platform secure storage.
- Reject redirects or provider URLs that do not meet app policy.
- Do not render remote or metadata HTML.

## 13. Connectivity and Failure Handling

### 13.1 Offline behavior

- Device tracks play immediately.
- Cached server tracks play offline.
- The app distinguishes “downloaded,” “server,” and “missing.”
- Search and imports show a clear offline state.
- Lyrics lookup retries only after an offline state ends or the user requests retry.

### 13.2 Import failures

- Invalid URL
- Unsupported source
- Downloader unavailable
- Timeout
- Low disk space
- Duplicate source
- Corrupt audio
- Verification failure
- Interruption/restart

The UI must retain partial progress and offer retry without duplicating completed items.

### 13.3 Playback failures

- If playback fails, show a non-destructive error.
- Refresh the library metadata.
- Preserve the queue.
- Skip to the next track only after an explicit policy or an app-controlled retry, never silently if the user is paused.

## 14. API and Service Boundaries

Mobile app calls the existing or future equivalents of:

| Capability | Service |
|---|---|
| Library | `/api/library` |
| Audio stream | `/api/audio/[name]` |
| Server download | `/api/downloads` |
| Import | `/api/import` |
| Search | `/api/search?q=` |
| Tracks | `/api/tracks/[id]` |
| Playlists | `/api/playlists` |
| Health/storage | `/api/health` |
| Lyrics | LRCLIB integration |

Native app services should separate:

- Audio engine
- Download/import service
- Library repository
- Playlist repository
- Listening history repository
- Lyrics provider
- Server API client
- Storage metrics

## 15. Performance Requirements

- App cold start to usable library: under 3 seconds on a mid-range device.
- URL import acknowledgement: within 1 second of submission.
- Search response: under 2 seconds after backend success.
- Library scroll: 60 fps for at least 500 tracks.
- Playback start: under 500 ms for an on-device track.
- Queue reorder: under 100 ms to update UI.
- Storage usage recalculation: under 2 seconds for 1000 tracks.
- Metadata update: no full-library re-render storms.
- Cover and waveform images: memory-cache with bounded cache size.
- Streaming: support HTTP range requests.
- Audio playback must remain independent of UI rendering.

## 16. Quality Gates

### 16.1 Functional acceptance

- Track import, playback, pause, seek, and resume pass on Android and iOS.
- Playlist URL import creates a named ordered playlist.
- Duplicate URLs do not create duplicate library records.
- Queue remains correct after shuffle and repeat changes.
- Favorites and playlists survive app restart.
- Device-only audio plays while offline.
- LRCLIB lookup is not performed when usable embedded lyrics exist.
- Missing/corrupt files produce visible error state.
- Background playback survives app suspension and lock.

### 16.2 Stability

- No audio session leak between track changes.
- No crash after interruption, low-memory warning, or storage eviction.
- Import cancellation leaves no orphaned temporary files.
- 8-hour soak test with queue and repeat playback enabled.
- Low-network and offline test suites pass.

### 16.3 Accessibility

- Main flow usable with VoiceOver/TalkBack.
- Dynamic text does not clip primary actions.
- Minimum touch target and contrast requirements pass.
- Reduced-motion mode disables EQ and decorative transitions.

## 17. Product Metrics

The app should collect metrics only with explicit opt-in.

### Launch and adoption

- First successful import rate
- First playback within 24 hours
- 7-day retained users
- PWA-to-native migration success

### Core behavior

- Import success and failure rate
- Median URL-to-playable time
- Offline playback success rate
- Session length
- Track completion rate
- Search-to-import conversion
- Playlist completion rate
- Resume success rate
- Crash-free sessions

### Storage

- Median device storage usage
- Low-storage warnings
- Device-track deletion
- Server-track cache use

### Privacy

- Percentage of sessions using connected server mode
- LRCLIB lookup rate
- Opt-in analytics adoption

No metric may expose track names, URLs, listening history, or audio files in analytics payloads.

## 18. Release Milestones

### Milestone 1 — Foundation

- Native project and design system
- Local library and private storage
- Core audio engine
- Mini-player and full player
- Favorites
- Basic import

### Milestone 2 — Feature parity

- Search
- Playlists
- Queue editing
- Listening history and resume
- Lyrics
- Daily mixes
- Server mode

### Milestone 3 — Mobile excellence

- Background audio
- Lock-screen controls
- Bluetooth/headphone controls
- Share-intent import
- Storage dashboard
- Offline/server caching
- Partial playlist recovery

### Milestone 4 — Store readiness

- iOS/Android production builds
- Accessibility and privacy review
- TestFlight/internal testing
- Store metadata and screenshots
- Crash reporting opt-in
- Backup/export and deletion controls

## 19. Out of Scope for MVP

- User accounts
- Social profiles
- Collaborative playlists
- Cross-user sync
- Streaming catalog/subscription
- Advertising
- Social feeds or recommendations
- Cloud backup
- AI-generated mixes
- Live radio
- Equalizer
- Cast-party features
- Unlicensed redistribution of copyrighted audio

## 20. Monetization

MVP is not monetized. No ad SDK or account wall is permitted.

Potential future monetization must preserve ownership and remain unrelated to user listening data. Candidate models include optional paid server tooling or paid sync infrastructure, subject to a separate product decision.

## 21. Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Platform storage eviction | Lost offline library | Persisted storage, warning, backup/export option |
| yt-dlp/provider restrictions | Imports fail | Remote/local backend fallback and actionable errors |
| Background audio restrictions | Playback interruption | Platform-specific service/session implementation |
| Large audio imports | Storage pressure | Size warning, cancellation, quota measurement |
| Copyright misuse | Legal and store risk | Clear local-use disclosure and source-use restrictions |
| Lyrics copyright | Redistributution risk | Link attribution; avoid permanent external lyrics caching |
| Server API timeout | Interrupted import | Chunking, resumable jobs, partial-state persistence |
| Native/PWA metadata mismatch | Duplicate records | Stable source/content identity and migration strategy |

## 22. Open Product Decisions

Before implementation, confirm:

1. Native app first or PWA as the primary mobile implementation?
2. Is a server required for import, or must the app bundle its own downloader backend?
3. Is iOS distribution a requirement for the MVP?
4. Should app-private tracks be exportable to Music/Downloads folders?
5. Should server-connected tracks automatically cache or remain network-only?
6. What is the maximum playlist import size?
7. Is listening analytics allowed only with opt-in or prohibited entirely?
8. Will the native app preserve PWA IndexedDB data through a migration flow?

---

## 23. Completion Criteria

This PRD is complete when an approved build:

- Runs standalone on Android and, if in scope, iOS.
- Requires no account.
- Imports and plays local audio offline.
- Supports favorites, playlists, queue, repeat, shuffle, lyrics, history, and daily mixes.
- Matches or exceeds PWA feature parity.
- Uses private app storage and transparent storage controls.
- Delivers background playback and platform media controls.
- Passes storage, interruption, accessibility, and offline acceptance tests.
