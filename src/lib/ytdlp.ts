import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {
  copyImportSidecars,
  readImportTextMetadata,
  selectImportedMediaFile,
} from "./importSidecars.mjs";
import { getLocalLibrary } from "./localLibrary";

const execFileAsync = promisify(execFile);

/**
 * Get the user's music folder for downloads.
 * On Windows: C:\Users\Username\Music\Muzic
 * On macOS/Linux: ~/Music/Muzic
 * In Docker/production: /app/data/audio
 */
export function getMusicFolder(): string {
  const isProduction = process.env.NODE_ENV === "production";
  const isDocker = typeof process.env.HOSTNAME !== "undefined" && process.env.HOSTNAME.length > 10;
  
  if (isProduction || isDocker) {
    return "/app/data/audio";
  }
  
  const home = os.homedir();
  const musicBase = process.platform === "win32"
    ? path.join(home, "Music")
    : path.join(home, "Music");
  return path.join(musicBase, "Muzic");
}

export const AUDIO_DIR = getMusicFolder();
const PYTHON = process.env.YTDLP_PYTHON ?? "python";
const SEARCH_TIMEOUT_MS = 120_000;
const IMPORT_TIMEOUT_MS = 600_000;  // 10 minutes for long downloads
const DOWNLOADER_ARGS = [
  "--no-cookies",
  "--no-cookies-from-browser",
  "--extractor-args",
  "youtube:player_client=android,ios,web_safari,web_embedded",
];

// Optional remote downloader backend (yt-dlp REST wrapper / hosted API).
// Set DOWNLOADER_API_URL to enable; DOWNLOADER_API_KEY if the instance requires one.
function normalizeRemoteUrl(value: string | undefined): string {
  const normalized = value?.trim().replace(/\/+$/, "") ?? "";
  if (
    !normalized ||
    normalized.includes("your-instance") ||
    normalized.includes("example.com")
  ) return "";
  return /^https?:\/\//i.test(normalized) ? normalized : "";
}

function normalizeRemoteKey(value: string | undefined): string {
  const normalized = value?.trim() ?? "";
  return normalized.startsWith("your-") ? "" : normalized;
}

const REMOTE_API = normalizeRemoteUrl(process.env.DOWNLOADER_API_URL);
const REMOTE_KEY = normalizeRemoteKey(process.env.DOWNLOADER_API_KEY);

export function remoteMode(): boolean {
  return REMOTE_API.length > 0;
}

async function remoteFetch(path: string, init?: RequestInit): Promise<Response> {
  const separator = path.includes("?") ? "&" : "?";
  const keyParam = REMOTE_KEY ? `${separator}apikey=${encodeURIComponent(REMOTE_KEY)}` : "";
  return fetch(`${REMOTE_API}${path}${keyParam}`, {
    ...init,
    signal: AbortSignal.timeout(120_000),
  });
}

function firstString(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function extractList(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload as Record<string, unknown>[];
  if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    for (const key of ["results", "entries", "data", "items", "videos", "tracks"]) {
      const value = obj[key];
      if (Array.isArray(value)) return value as Record<string, unknown>[];
    }
  }
  return [];
}

function findAudioUrl(payload: unknown): string {
  const candidates = [
    "url", "download_url", "audio_url", "file", "link", "src",
    "data.url", "result.url", "download.url", "file.url",
  ];
  const queue: unknown[] = [payload];
  const seen = new Set<unknown>();
  while (queue.length) {
    const node = queue.shift();
    if (!node || typeof node !== "object" || seen.has(node)) continue;
    seen.add(node);
    if (Array.isArray(node)) { queue.push(...node); continue; }
    const obj = node as Record<string, unknown>;
    for (const path of candidates) {
      const parts = path.split(".");
      let cur: unknown = obj;
      for (const part of parts) cur = cur && typeof cur === "object" ? (cur as Record<string, unknown>)[part] : undefined;
      if (typeof cur === "string" && /^https?:\/\//i.test(cur)) return cur;
    }
    for (const value of Object.values(obj)) {
      if (value && typeof value === "object") queue.push(value);
    }
  }
  return "";
}

function findTaskId(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const obj = payload as Record<string, unknown>;
  for (const key of ["task_id", "job_id", "id", "taskId", "jobId"]) {
    const value = obj[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
  }
  return "";
}

async function remoteSearch(query: string, limit: number): Promise<YtSearchResult[]> {
  const response = await remoteFetch(`/search?q=${encodeURIComponent(query)}&limit=${limit}`);
  if (!response.ok) throw new Error(`Search API error (${response.status})`);
  const payload = await response.json();
  return extractList(payload)
    .map((entry) => {
      const id = firstString(entry.id, entry.videoId, entry.video_id);
      const rawUrl = firstString(entry.url, entry.webpage_url, entry.link);
      const url = /^https?:\/\//i.test(rawUrl)
        ? rawUrl
        : id
          ? `https://www.youtube.com/watch?v=${id}`
          : "";
      if (!url) return null;
      const thumbs = Array.isArray(entry.thumbnails) ? (entry.thumbnails as { url?: string }[]) : [];
      const thumbnail =
        firstString(entry.thumbnail, entry.thumbnail_url) ||
        [...thumbs].reverse().find((t) => t?.url)?.url ||
        (id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : "");
      return {
        id: id || url,
        title: firstString(entry.title, entry.name) || "Untitled",
        channel: firstString(entry.channel, entry.uploader, entry.author, entry.creator) || "Unknown channel",
        duration: Math.max(0, Math.round(Number(entry.duration ?? entry.length_seconds) || 0)),
        thumbnail,
        url,
      };
    })
    .filter((r): r is YtSearchResult => r !== null);
}

async function remoteInfo(url: string): Promise<Record<string, unknown>> {
  for (const path of [`/info?url=${encodeURIComponent(url)}`, `/video/info?url=${encodeURIComponent(url)}`]) {
    try {
      const response = await remoteFetch(path);
      if (response.ok) {
        const payload = await response.json();
        // Unwrap common envelopes like { data: {...} } or { result: {...} }
        if (payload && typeof payload === "object") {
          const obj = payload as Record<string, unknown>;
          const inner = obj.data ?? obj.result ?? obj.video ?? obj.info;
          if (inner && typeof inner === "object") return inner as Record<string, unknown>;
          return obj;
        }
      }
    } catch { /* try next endpoint shape */ }
  }
  return {};
}

async function remoteDownload(url: string): Promise<{ audioUrl: string; payload: Record<string, unknown> }> {
  const body: Record<string, unknown> = { url };
  if (REMOTE_KEY) body.apikey = REMOTE_KEY;

  let response = await remoteFetch(`/download`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.status === 404 || response.status === 405) {
    response = await remoteFetch(`/download?url=${encodeURIComponent(url)}`);
  }
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Download API error (${response.status})${text ? `: ${text.slice(0, 160)}` : ""}`);
  }

  let payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  let audioUrl = findAudioUrl(payload);

  // Async task-style APIs: poll until a URL appears.
  const taskId = findTaskId(payload);
  if (!audioUrl && taskId) {
    const deadline = Date.now() + 240_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 3_000));
      for (const path of [`/tasks/${taskId}`, `/download/${taskId}`, `/jobs/${taskId}`]) {
        try {
          const poll = await remoteFetch(path);
          if (!poll.ok) continue;
          payload = (await poll.json()) as Record<string, unknown>;
          audioUrl = findAudioUrl(payload);
          if (audioUrl) break;
          const status = firstString(payload.status, payload.state).toLowerCase();
          if (["error", "failed", "cancelled"].includes(status)) {
            throw new Error(firstString(payload.error, payload.message) || "Download failed");
          }
        } catch (error) {
          if (error instanceof Error && error.message === "Download failed") throw error;
        }
      }
      if (audioUrl) break;
    }
  }

  if (!audioUrl) throw new Error("Download API did not return an audio URL");
  return { audioUrl, payload };
}

export type YtSearchResult = {
  id: string;
  title: string;
  channel: string;
  duration: number;
  thumbnail: string;
  url: string;
};

export type ImportedMedia = {
  id: string;
  fileName: string;
  src: string;
  size: number;
  title: string;
  artist: string;
  album: string;
  duration: number;
  cover: string;
  sourceUrl: string;
  metadata: Record<string, unknown>;
};

function ytdlpError(error: unknown): Error {
  const err = error as { stderr?: string; message?: string };
  const detail = (err.stderr || err.message || "yt-dlp failed").trim().split("\n").slice(-3).join(" ");
  return new Error(detail.slice(0, 300));
}

async function runYtDlp(args: string[], timeoutMs: number): Promise<string> {
  try {
    const { stdout } = await execFileAsync(PYTHON, ["-m", "yt_dlp", ...DOWNLOADER_ARGS, ...args], {
      timeout: timeoutMs,
      maxBuffer: 64 * 1024 * 1024,
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
    });
    return stdout;
  } catch (error) {
    throw ytdlpError(error);
  }
}

/**
 * Get metadata directly from yt-dlp without saving files to disk
 */
export async function getMetadata(url: string): Promise<Record<string, unknown>> {
  if (remoteMode()) return remoteInfo(url);
  try {
    const stdout = await runYtDlp(
      [
        "--dump-json",
        "--no-playlist",
        "--no-warnings",
        "--socket-timeout", "30",
        "--retries", "3",
        url,
      ],
      90_000,
    );
    return JSON.parse(stdout) as Record<string, unknown>;
  } catch (error) {
    console.warn("Failed to fetch metadata for", url, error);
    return {};
  }
}

export async function searchSongs(query: string, limit = 10, kind: "song" | "video" = "song"): Promise<YtSearchResult[]> {
  const searchQuery = kind === "video" ? `${query} official music video` : query;
  if (remoteMode()) return remoteSearch(searchQuery, limit);
  const stdout = await runYtDlp(
    [
      `ytsearch${limit}:${searchQuery}`,
      "--flat-playlist",
      "--dump-single-json",
      "--no-warnings",
      "--socket-timeout", "20",
      "--extractor-retries", "2",
    ],
    SEARCH_TIMEOUT_MS,
  );
  const data = JSON.parse(stdout) as { entries?: Record<string, unknown>[] };
  return (data.entries ?? [])
    .filter((entry) => entry && entry.id)
    .map((entry) => {
      const thumbs = Array.isArray(entry.thumbnails) ? (entry.thumbnails as { url?: string }[]) : [];
      const thumbnail =
        [...thumbs].reverse().find((t) => t?.url)?.url ??
        `https://i.ytimg.com/vi/${entry.id}/hqdefault.jpg`;
      const rawUrl = typeof entry.url === "string" ? entry.url : "";
      return {
        id: String(entry.id),
        title: String(entry.title ?? "Untitled"),
        channel: String(entry.channel ?? entry.uploader ?? "Unknown channel"),
        duration: Math.max(0, Math.round(Number(entry.duration) || 0)),
        thumbnail,
        url: /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://www.youtube.com/watch?v=${entry.id}`,
      };
    });
}

export function guessYoutubeId(url: string): string | null {
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?[^#]*v=|shorts\/|embed\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/,
  );
  return match?.[1] ?? null;
}

export function isPlaylistUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (["youtube.com", "www.youtube.com", "music.youtube.com", "m.youtube.com"].includes(host)) {
      return url.pathname === "/playlist" || Boolean(url.searchParams.get("list"));
    }
    if (host === "soundcloud.com" || host === "www.soundcloud.com") {
      return url.pathname.split("/").includes("sets");
    }
    return false;
  } catch {
    return false;
  }
}

async function remoteImport(pageUrl: string): Promise<ImportedMedia> {
  const [{ audioUrl, payload }, meta] = await Promise.all([
    remoteDownload(pageUrl),
    remoteInfo(pageUrl),
  ]);

  const str = (...keys: string[]): string => {
    for (const key of keys) {
      const value = meta[key];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
    return "";
  };
  const payloadStr = (key: string): string => {
    const value = payload[key];
    return typeof value === "string" ? value.trim() : "";
  };

  const rawId =
    str("id", "video_id") ||
    payloadStr("id") ||
    guessYoutubeId(pageUrl) ||
    `track-${Date.now()}`;
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, "_") || "track";
  const extMatch = /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(audioUrl);
  const ext = extMatch?.[1]?.toLowerCase() ?? "mp3";
  const fileName = `yt-${id}.${ext}`;

  return {
    id,
    fileName,
    src: `/api/proxy-audio?u=${encodeURIComponent(audioUrl)}`,
    size: 0,
    title: str("title", "name") || payloadStr("title") || "Imported track",
    artist: str("artist", "uploader", "channel", "creator", "author") || payloadStr("uploader") || "Unknown artist",
    album: str("album", "playlist_title", "playlist") || "Downloads",
    duration: Math.max(0, Math.round(Number(meta.duration ?? payload.duration) || 0)),
    cover: str("thumbnail", "thumbnail_url", "cover") || payloadStr("thumbnail") || "",
    sourceUrl: pageUrl,
    metadata: meta,
  };
}

export async function ytdlpVersion(): Promise<string | null> {
  if (remoteMode()) return "remote-api";
  try {
    const { stdout } = await execFileAsync(PYTHON, ["-m", "yt_dlp", "--version"], {
      timeout: 15_000,
      windowsHide: true,
    });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

export type PlaylistImportResult = {
  playlist: {
    id: string;
    name: string;
    cover: string;
    sourceUrl: string;
    trackCount: number;
  };
  tracks: ImportedMedia[];
  skipped: number;
};

/**
 * Import a single track (existing behavior)
 */
export async function importFromUrl(pageUrl: string): Promise<ImportedMedia> {
  if (remoteMode()) return remoteImport(pageUrl);
  await fs.mkdir(AUDIO_DIR, { recursive: true });
  const tmpDir = path.join(AUDIO_DIR, `.import-${randomUUID()}`);
  await fs.mkdir(tmpDir, { recursive: true });

  try {
    await runYtDlp(
      [
        "--no-playlist",
        "--no-warnings",
        "--newline",
        "-f", "bestaudio[ext=m4a]/bestaudio[acodec^=mp4a]/bestaudio/best",
        "--socket-timeout", "20",
        "--retries", "2",
        "--write-info-json",
        "--write-annotations",
        "--write-description",
        "--xattrs",
        "-o", path.join(tmpDir, "%(id)s.%(ext)s"),
        pageUrl,
      ],
      IMPORT_TIMEOUT_MS,
    );

    const files = await fs.readdir(tmpDir);
    const infoFile = files.find((f) => f.endsWith(".info.json"));
    const mediaFile = selectImportedMediaFile(files);
    if (!mediaFile) throw new Error("Download finished but produced no supported audio file");

    let meta: Record<string, unknown> = {};
    if (infoFile) {
      try {
        meta = JSON.parse(await fs.readFile(path.join(tmpDir, infoFile), "utf8")) as Record<string, unknown>;
      } catch { /* metadata is best-effort */ }
    }
    meta = await readImportTextMetadata(tmpDir, mediaFile, meta);

    const rawId = String(meta.id ?? mediaFile.replace(/\.[^.]+$/, ""));
    const id = rawId.replace(/[^a-zA-Z0-9_-]/g, "_") || "track";
    const ext = path.extname(mediaFile).replace(/^\./, "") || "m4a";
    const fileName = `yt-${id}.${ext}`;
    const dest = path.join(AUDIO_DIR, fileName);
    await fs.rename(path.join(tmpDir, mediaFile), dest);
    await copyImportSidecars(tmpDir, AUDIO_DIR, mediaFile, fileName);
    const stat = await fs.stat(dest);

    const str = (...keys: string[]) => {
      for (const key of keys) {
        const value = meta[key];
        if (typeof value === "string" && value.trim()) return value.trim();
      }
      return "";
    };

    return {
      id,
      fileName,
      src: `/api/audio/${fileName}`,
      size: stat.size,
      title: str("title") || "Imported track",
      artist: str("artist", "uploader", "channel", "creator") || "Unknown artist",
      album: str("album", "playlist_title", "playlist") || "Downloads",
      duration: Math.max(0, Math.round(Number(meta.duration) || 0)),
      cover: str("thumbnail") || "",
      sourceUrl: pageUrl,
      metadata: meta,
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Import a playlist from a playlist URL
 */
export async function importPlaylist(
  playlistUrl: string,
  onProgress?: (current: number, total: number, currentTrack: string) => void
): Promise<PlaylistImportResult> {
  if (remoteMode()) {
    // For remote mode, we'd need a remote playlist import endpoint
    // For now, fall back to single track import
    const track = await remoteImport(playlistUrl);
    return {
      playlist: { id: "", name: "Imported playlist", cover: track.cover, sourceUrl: playlistUrl, trackCount: 1 },
      tracks: [track],
      skipped: 0,
    };
  }

  await fs.mkdir(AUDIO_DIR, { recursive: true });
  const tmpDir = path.join(AUDIO_DIR, `.import-pl-${randomUUID()}`);
  await fs.mkdir(tmpDir, { recursive: true });

  try {
    // First, get playlist metadata with flat-playlist
    const stdout = await runYtDlp(
      [
        "--flat-playlist",
        "--dump-single-json",
        "--no-warnings",
        "--socket-timeout", "30",
        "--retries", "3",
        playlistUrl,
      ],
      120_000,
    );

    const playlistMeta = JSON.parse(stdout) as Record<string, unknown>;
    const entries = Array.isArray(playlistMeta.entries) ? playlistMeta.entries : [];
    if (entries.length === 0) throw new Error("No tracks found in playlist");

    const playlistId = String(playlistMeta.id ?? `playlist-${Date.now()}`);
    const playlistName = String(playlistMeta.title ?? "Imported playlist");
    const playlistCover = String(playlistMeta.thumbnail ?? "");

    const importedTracks: ImportedMedia[] = [];
    let skipped = 0;

    // Check for existing tracks in library to skip duplicates
    const existingLibrary = await getLocalLibrary();
    const existingUrls = new Set([
      ...existingLibrary.tracks.map((t) => t.sourceUrl),
      ...existingLibrary.tracks.map((t) => t.metadata?.webpage_url ?? "").filter(Boolean),
    ]);

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const entryUrl = String(entry.webpage_url ?? entry.url ?? `https://www.youtube.com/watch?v=${entry.id}`);
      
      if (existingUrls.has(entryUrl)) {
        skipped++;
        continue;
      }

      onProgress?.(importedTracks.length + 1, entries.length, String(entry.title ?? `Track ${i + 1}`));

      try {
        // Download individual track
        const trackTmpDir = path.join(tmpDir, `track-${i}`);
        await fs.mkdir(trackTmpDir, { recursive: true });

        await runYtDlp(
          [
            "--no-playlist",
            "--no-warnings",
            "--newline",
            "-f", "bestaudio[ext=m4a]/bestaudio[acodec^=mp4a]/bestaudio/best",
            "--socket-timeout", "20",
            "--retries", "2",
            "--write-info-json",
            "--write-annotations",
            "--write-description",
            "--xattrs",
            "-o", path.join(trackTmpDir, "%(id)s.%(ext)s"),
            entryUrl,
          ],
          IMPORT_TIMEOUT_MS,
        );

        const files = await fs.readdir(trackTmpDir);
        const infoFile = files.find((f) => f.endsWith(".info.json"));
        const mediaFile = selectImportedMediaFile(files);
        if (!mediaFile) {
          skipped++;
          continue;
        }

        let meta: Record<string, unknown> = {};
        if (infoFile) {
          try {
            meta = JSON.parse(await fs.readFile(path.join(trackTmpDir, infoFile), "utf8")) as Record<string, unknown>;
          } catch { /* metadata is best-effort */ }
        }
        meta = await readImportTextMetadata(trackTmpDir, mediaFile, meta);

        const rawId = String(meta.id ?? mediaFile.replace(/\.[^.]+$/, ""));
        const id = rawId.replace(/[^a-zA-Z0-9_-]/g, "_") || `track-${i}`;
        const ext = path.extname(mediaFile).replace(/^\./, "") || "m4a";
        const fileName = `yt-${id}.${ext}`;
        const dest = path.join(AUDIO_DIR, fileName);
        await fs.rename(path.join(trackTmpDir, mediaFile), dest);
        await copyImportSidecars(trackTmpDir, AUDIO_DIR, mediaFile, fileName);
        const stat = await fs.stat(dest);

        const str = (...keys: string[]) => {
          for (const key of keys) {
            const value = meta[key];
            if (typeof value === "string" && value.trim()) return value.trim();
          }
          return "";
        };

        importedTracks.push({
          id,
          fileName,
          src: `/api/audio/${fileName}`,
          size: stat.size,
          title: str("title") || String(entry.title ?? `Track ${i + 1}`),
          artist: str("artist", "uploader", "channel", "creator") || String(entry.uploader ?? "Unknown artist"),
          album: str("album", "playlist_title", "playlist") || playlistName,
          duration: Math.max(0, Math.round(Number(meta.duration) || 0)),
          cover: str("thumbnail") || String(entry.thumbnail ?? ""),
          sourceUrl: entryUrl,
          metadata: meta,
        });
      } catch (trackError) {
        console.warn(`Failed to import track ${i + 1}:`, trackError);
        skipped++;
      }
    }

    return {
      playlist: { id: playlistId, name: playlistName, cover: playlistCover, sourceUrl: playlistUrl, trackCount: importedTracks.length },
      tracks: importedTracks,
      skipped,
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
