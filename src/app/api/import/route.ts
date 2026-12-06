import { importFromUrl, importPlaylist, isPlaylistUrl, ytdlpVersion, getMetadata, remoteMode, AUDIO_DIR } from "@/lib/ytdlp";
import { getLocalLibrary } from "@/lib/localLibrary";
import { updateLocalState } from "@/lib/localState";

export const dynamic = "force-dynamic";
export const maxDuration = 600; // 10 minutes for playlist imports

export async function POST(request: Request) {
  let body: { url?: string; format?: "audio" | "video" };
  try {
    body = (await request.json()) as { url?: string; format?: "audio" | "video" };
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const url = body.url?.trim() ?? "";
  if (!/^https?:\/\//i.test(url) || url.length > 2000) {
    return Response.json({ error: "Provide a valid http(s) URL" }, { status: 400 });
  }
  if (!(await ytdlpVersion())) {
    return Response.json({ error: "yt-dlp is not installed on this server" }, { status: 503 });
  }

  try {
    // Check if this is a playlist URL
    if (isPlaylistUrl(url)) {
      const result = await importPlaylist(url, (current, total, currentTrack) => {
        // Could emit SSE events here for progress tracking
        console.log(`Playlist import: ${current}/${total} - ${currentTrack}`);
      });

      // For remote mode, return tracks for client-side storage
      if (remoteMode()) {
        return Response.json({
          remote: true,
          playlist: result.playlist,
          tracks: result.tracks.map((media) => ({
            id: media.id,
            slug: media.id,
            title: media.title,
            artist: media.artist,
            album: media.album,
            genre: "Downloaded",
            duration: media.duration,
            cover: media.cover,
            tone: "#8b5cf6",
            src: media.src,
            plays: 0,
            favorite: false,
            isLocal: true,
            sourceUrl: media.sourceUrl,
            fileName: media.fileName,
            size: media.size,
            metadata: media.metadata,
            createdAt: new Date(),
          })),
          skipped: result.skipped,
        });
      }

      // Local mode: tracks are already saved to server folder, now persist playlist to local state
      await updateLocalState(AUDIO_DIR, (state) => ({
        ...state,
        playlists: [
          ...state.playlists,
          {
            id: result.playlist.id,
            name: result.playlist.name,
            description: "",
            accent: "#8b5cf6",
            trackIds: result.tracks.map((t) => t.id),
            createdAt: new Date().toISOString(),
            cover: result.playlist.cover,
            sourceUrl: result.playlist.sourceUrl,
            status: "ready",
            expectedTracks: result.tracks.length,
          },
        ],
      }));

      return Response.json({
        playlist: result.playlist,
        tracks: result.tracks.length,
        skipped: result.skipped,
      });
    }

    // Single track import (existing behavior)
    const media = await importFromUrl(url);

    // Remote backend: nothing is written to the server folder — the client
    // stores the proxied stream directly into device storage.
    if (remoteMode()) {
      return Response.json({
        remote: true,
        track: {
          id: media.id,
          slug: media.id,
          title: media.title,
          artist: media.artist,
          album: media.album,
          genre: "Downloaded",
          duration: media.duration,
          cover: media.cover,
          tone: "#8b5cf6",
          src: media.src,
          plays: 0,
          favorite: false,
          isLocal: true,
          sourceUrl: url,
          fileName: media.fileName,
          size: media.size,
          metadata: media.metadata,
          createdAt: new Date(),
        },
      });
    }

    // Fetch fresh metadata to get proper title, artist, etc.
    try {
      const meta = await getMetadata(url);
      const str = (...keys: string[]): string => {
        for (const key of keys) {
          const value = meta[key];
          if (typeof value === "string" && value.trim()) return value.trim();
        }
        return "";
      };

      const title = str("title") || media.title;
      const artist = str("artist", "uploader", "channel", "creator") || media.artist;
      const album = str("album", "playlist_title") || media.album;
      const cover = str("thumbnail") || media.cover;

      // Update the track with better metadata
      // We'll read the existing track, update it, and save back
      const library = await getLocalLibrary();
      const existing = library.tracks.find((t) => t.id === media.id);

      if (existing) {
        return Response.json({
          track: { ...existing, title, artist, album, cover, metadata: { ...media.metadata, ...meta } },
          metadataUpdated: true,
        });
      }
    } catch (metaError) {
      console.warn("Could not fetch metadata for", url, metaError);
      // Fall back to existing metadata
    }

    // Return the updated library
    const library = await getLocalLibrary();
    const track = library.tracks.find((t) => t.id === media.id);

    return Response.json({
      track: track ? { ...track, metadata: media.metadata } : {
        id: media.id,
        slug: media.id,
        title: media.title,
        artist: media.artist,
        album: media.album,
        genre: "Downloaded",
        duration: media.duration,
        cover: media.cover,
        tone: "#8b5cf6",
        src: media.src,
        plays: 0,
        favorite: false,
        isLocal: true,
        sourceUrl: url,
        fileName: media.fileName,
        size: media.size,
        metadata: media.metadata,
        createdAt: new Date(),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Import failed";
    return Response.json({ error: message || "Import failed" }, { status: 502 });
  }
}
