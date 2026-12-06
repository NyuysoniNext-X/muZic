import fs from "node:fs/promises";
import path from "node:path";
import { AUDIO_DIR, getMetadata } from "./ytdlp";
import { readImportTextMetadata } from "./importSidecars.mjs";
import { readLocalState } from "./localState";

export { AUDIO_DIR };

export type LocalTrack = {
  id: string;
  slug: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  duration: number;
  cover: string;
  tone: string;
  src: string;
  plays: number;
  favorite: boolean;
  isLocal: boolean;
  sourceUrl: string;
  metadata?: Record<string, unknown>;
  fileName: string;
  size: number;
  createdAt: Date;
};

export type LocalPlaylist = {
  id: string;
  name: string;
  description: string;
  accent: string;
  trackIds: string[];
  createdAt: Date;
  cover?: string;
  sourceUrl?: string;
  status?: "importing" | "ready";
  expectedTracks?: number;
};

export type LocalLibraryPayload = {
  tracks: LocalTrack[];
  playlists: LocalPlaylist[];
  settings: Record<string, string>;
  stats: {
    libraryCount: number;
    totalPlays: number;
    totalSize: number;
  };
};

const TONES = ["#d7ff57", "#63d6ff", "#ff8a5b", "#e77ad9", "#a9a6ff", "#4fe3cf"];
const SUPPORTED_EXTENSIONS = [".m4a", ".mp3", ".webm", ".opus", ".ogg", ".aac", ".wav", ".flac", ".mp4"];

function pickTone(id: string): string {
  const hash = id.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return TONES[hash % TONES.length];
}

async function readMetadataFile(audioPath: string): Promise<Record<string, unknown> | null> {
  const infoPath = audioPath.replace(/\.[^.]+$/, ".info.json");
  try {
    const content = await fs.readFile(infoPath, "utf8");
    return JSON.parse(content) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function scanMusicFolder(): Promise<LocalTrack[]> {
  const tracks: LocalTrack[] = [];
  
  try {
    await fs.mkdir(AUDIO_DIR, { recursive: true });
    const files = await fs.readdir(AUDIO_DIR);
    
    for (const file of files) {
      try {
        const ext = path.extname(file).toLowerCase();
        if (!SUPPORTED_EXTENSIONS.includes(ext)) continue;
        if (file.startsWith(".")) continue;

        const filePath = path.join(AUDIO_DIR, file);
        const stat = await fs.stat(filePath);
        if (!stat.isFile()) continue;

        const id = file.replace(/\.[^.]+$/, "");
        let meta = await readMetadataFile(filePath);
        meta = await readImportTextMetadata(AUDIO_DIR, file, meta ?? {});

        // If no metadata or text sidecars exist, fetch metadata once and cache it locally.
        if (Object.keys(meta).length === 0) {
          try {
            // Extract the yt-dlp video ID from the filename
            // Files are named like: yt-3UbXpItGj9Y.m4a
            const ytId = id.replace(/^yt-/, "");
            const videoUrl = `https://www.youtube.com/watch?v=${ytId}`;
            meta = await getMetadata(videoUrl);
            if (meta && Object.keys(meta).length > 0) {
              const infoPath = filePath.replace(/\.[^.]+$/, ".info.json");
              await fs.writeFile(infoPath, JSON.stringify(meta), "utf8").catch(() => {});
            }
          } catch {
            // If metadata fetch fails, use filename-based defaults
            meta = {};
          }
        }

        const str = (...keys: string[]): string => {
          for (const key of keys) {
            const value = meta?.[key];
            if (typeof value === "string" && value.trim()) return value.trim();
          }
          return "";
        };

        const title = str("title") || id.replace(/[-_]+/g, " ");
        const artist = str("artist", "uploader", "channel", "creator") || "Unknown artist";
        const album = str("album", "playlist_title") || "Downloads";
        const duration = Math.max(0, Math.round(Number(meta?.duration) || 0));
        const cover = str("thumbnail") || "";
        const sourceUrl = str("webpage_url", "original_url") || "";

        tracks.push({
          id,
          slug: id,
          title,
          artist,
          album,
          genre: "Downloaded",
          duration,
          cover,
          tone: pickTone(id),
          src: `/api/audio/${file}`,
          plays: 0,
          favorite: false,
          isLocal: true,
          sourceUrl,
          fileName: file,
          size: stat.size,
          createdAt: stat.mtime,
        });
      } catch (error) {
        console.warn(`Skipping unreadable file ${file}:`, error);
      }
    }
  } catch (error) {
    console.error("Error scanning music folder:", error);
  }
  
  return tracks.sort((a, b) => a.title.localeCompare(b.title));
}

export async function getLocalLibrary(): Promise<LocalLibraryPayload> {
  const [tracks, state] = await Promise.all([scanMusicFolder(), readLocalState(AUDIO_DIR)]);

  return {
    tracks,
    playlists: state.playlists.map((playlist) => ({
      ...playlist,
      id: String(playlist.id ?? ""),
      name: String(playlist.name ?? "Untitled playlist"),
      description: String(playlist.description ?? ""),
      accent: String(playlist.accent ?? "#8b5cf6"),
      trackIds: Array.isArray(playlist.trackIds) ? playlist.trackIds.map(String) : [],
      createdAt: new Date(String(playlist.createdAt ?? Date.now())),
    })) as LocalPlaylist[],
    settings: state.settings,
    stats: {
      libraryCount: tracks.length,
      totalPlays: tracks.reduce((sum, t) => sum + t.plays, 0),
      totalSize: tracks.reduce((sum, t) => sum + t.size, 0),
    },
  };
}

export async function deleteTrack(fileName: string): Promise<boolean> {
  try {
    const filePath = path.join(AUDIO_DIR, fileName);

    await fs.unlink(filePath);
    const stem = filePath.replace(/\.[^.]+$/, "");
    await Promise.all([
      `${stem}.info.json`,
      `${stem}.description`,
      `${stem}.annotations.xml`,
    ].map((sidecar) => fs.unlink(sidecar).catch(() => {})));
    
    return true;
  } catch {
    return false;
  }
}
