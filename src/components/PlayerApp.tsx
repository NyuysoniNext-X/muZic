"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { LocalLibraryPayload, LocalTrack } from "@/lib/localLibrary";
import {
  deleteStoredTrack,
  deviceStorageAvailable,
  getStoredTrack,
  listStoredTracks,
  requestDeviceStoragePersistence,
  saveStoredTrack,
  type StoredTrack,
} from "@/lib/deviceStore";
import { Icon, type IconName } from "./Icons";
import { formatBytes, formatTime } from "@/lib/format";
import { getActiveLyricIndex, parseSyncedLyrics } from "@/lib/syncedLyrics";
import {
  buildDailyMixes,
  getListeningSummary,
  insertQueueItemNext,
  moveQueueItem,
  type ListeningEntry,
} from "@/lib/listeningModel.mjs";

type View = "library" | "import" | "favorites" | "downloads" | "settings" | "playlists";
type SearchResult = { id: string; title: string; channel: string; duration: number; thumbnail: string; url: string };
type RemoteLyrics = {
  status: "loading" | "ready" | "not_found" | "instrumental" | "error";
  lyrics?: string;
  syncedLyrics?: string;
  error?: string;
  retryAfterSeconds?: number;
};
type Playlist = {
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

const FAV_KEY = "muzic-favorites";
const VOLUME_KEY = "muzic-volume";
const PLAYBACK_KEY = "muzic-playback";

type PlaybackSnapshot = {
  trackId: string;
  position: number;
  queueIds: string[];
  history: ListeningEntry[];
};

function loadFavorites(): Record<string, boolean> {
  try {
    return JSON.parse(window.localStorage.getItem(FAV_KEY) ?? "{}") as Record<string, boolean>;
  } catch {
    return {};
  }
}

function loadVolume(): number {
  try {
    const value = Number(window.localStorage.getItem(VOLUME_KEY));
    return Number.isFinite(value) && value >= 0 && value <= 1 ? value : 0.82;
  } catch {
    return 0.82;
  }
}

function readPlaybackSnapshot(): PlaybackSnapshot | null {
  try {
    const raw = window.localStorage.getItem(PLAYBACK_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<PlaybackSnapshot>;
    if (
      typeof value.trackId !== "string" ||
      typeof value.position !== "number" ||
      !Array.isArray(value.queueIds) ||
      !Array.isArray(value.history)
    ) return null;
    return {
      trackId: value.trackId,
      position: Math.max(0, value.position),
      queueIds: value.queueIds.filter((id): id is string => typeof id === "string"),
      history: value.history.filter((entry): entry is ListeningEntry =>
        !!entry &&
        typeof entry.trackId === "string" &&
        typeof entry.playedAt === "string" &&
        typeof entry.listenedSeconds === "number",
      ).slice(0, 2000),
    };
  } catch {
    return null;
  }
}

function trackLyrics(track: LocalTrack | undefined): string {
  if (!track?.metadata) return "";
  for (const key of ["lyrics", "lyric", "unsyncedlyrics", "syncedlyrics", "lyrics_text"]) {
    const value = metadataLyricText(track.metadata[key]);
    if (value) return value;
  }
  return "";
}

function metadataLyricText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    return value
      .map((line) => typeof line === "string" ? line : line && typeof line === "object" && "text" in line ? String(line.text) : "")
      .filter(Boolean)
      .join("\n")
      .trim();
  }
  if (value && typeof value === "object" && "text" in value && typeof value.text === "string") {
    return value.text.trim();
  }
  return "";
}

function trackSyncedLyrics(track: LocalTrack | undefined): string {
  if (!track?.metadata) return "";
  for (const key of ["syncedlyrics", "synced_lyrics", "lrc", "lyrics_lrc"]) {
    const value = metadataLyricText(track.metadata[key]);
    if (value && parseSyncedLyrics(value).length) return value;
  }
  const lyrics = trackLyrics(track);
  return parseSyncedLyrics(lyrics).length ? lyrics : "";
}

const NAV: { id: View; label: string; icon: IconName }[] = [
  { id: "library", label: "Library", icon: "disc" },
  { id: "import", label: "Import", icon: "search" },
  { id: "favorites", label: "Favorites", icon: "heart" },
  { id: "playlists", label: "Playlists", icon: "list" },
  { id: "downloads", label: "Folder", icon: "download" },
  { id: "settings", label: "Settings", icon: "settings" },
];
const MIX_ICONS: IconName[] = ["layers", "repeat", "shuffle"];

async function api<T = Record<string, unknown>>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "Request failed");
  return data;
}

export default function PlayerApp({ initial }: { initial: LocalLibraryPayload }) {
  const [library, setLibrary] = useState(initial);
  const [deviceTracks, setDeviceTracks] = useState<LocalTrack[]>([]);
  const [view, setView] = useState<View>("library");
  const [query, setQuery] = useState("");
  const [currentId, setCurrentId] = useState(initial.tracks[0]?.id ?? "");
  const [queueOrder, setQueueOrder] = useState<string[]>([]);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(initial.tracks[0]?.duration ?? 0);
  const [volume, setVolume] = useState(0.82);
  const [favOverrides, setFavOverrides] = useState<Record<string, boolean>>({});
  const [muted, setMuted] = useState(false);
  const [repeat, setRepeat] = useState<"off" | "all" | "one">("off");
  const [shuffle, setShuffle] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [importUrl, setImportUrl] = useState("");
  const [importQuery, setImportQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [importing, setImporting] = useState<string[]>([]);
  const [searchCategory, setSearchCategory] = useState<"songs" | "videos" | "playlists">("songs");
  const [expanded, setExpanded] = useState(false);
  const [roomPanel, setRoomPanel] = useState<"queue" | "lyrics">("queue");
  const [remoteLyrics, setRemoteLyrics] = useState<Record<string, RemoteLyrics>>({});
  const [lyricsRetryVersion, setLyricsRetryVersion] = useState(0);
  const [history, setHistory] = useState<ListeningEntry[]>([]);
  const [playbackRestored, setPlaybackRestored] = useState(false);
  const [resumeSnapshot, setResumeSnapshot] = useState<{ trackId: string; position: number } | null>(null);

  const [playlists, setPlaylists] = useState<Playlist[]>(initial.playlists ?? []);
  const [playlistDetail, setPlaylistDetail] = useState<Playlist | null>(null);
  const [showCreatePlaylist, setShowCreatePlaylist] = useState(false);
  const [createPlaylistName, setCreatePlaylistName] = useState("");

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const blobUrls = useRef(new Map<string, string>());
  const lastAudioTime = useRef(0);
  const lastProgressWrite = useRef(0);
  const historyEntryId = useRef("");
  const pendingSeek = useRef(0);
  const activeTrackId = useRef(currentId);
  const lyricsRequests = useRef(new Set<string>());
  const remoteLyricsRef = useRef<Record<string, RemoteLyrics>>({});
  const lrclibRetryAfter = useRef(0);
  const lyricScrollerRef = useRef<HTMLDivElement | null>(null);
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);

  const tracks = useMemo(() => {
    const serverIds = new Set(library.tracks.map((t) => t.id));
    const merged = [...deviceTracks.filter((t) => !serverIds.has(t.id)), ...library.tracks];
    return merged.sort((a, b) => a.title.localeCompare(b.title));
  }, [deviceTracks, library.tracks]);
  const queueIds = useMemo(() => {
    const available = new Set(tracks.map((track) => track.id));
    const valid = queueOrder.filter((id) => available.has(id));
    return [...valid, ...tracks.map((track) => track.id).filter((id) => !valid.includes(id))];
  }, [queueOrder, tracks]);

  const stats = useMemo(
    () => ({
      libraryCount: tracks.length,
      totalPlays: tracks.reduce((sum, t) => sum + t.plays, 0),
      totalSize: tracks.reduce((sum, t) => sum + t.size, 0),
    }),
    [tracks],
  );

  const current = useMemo(() => tracks.find((t) => t.id === currentId) ?? tracks[0], [tracks, currentId]);
  const listeningSummary = useMemo(() => getListeningSummary(history, tracks), [history, tracks]);
  const embeddedLyrics = trackLyrics(current);
  const embeddedSyncedLyrics = trackSyncedLyrics(current);
  const fetchedLyrics = remoteLyrics[current?.id ?? ""];
  const syncedLyrics = embeddedSyncedLyrics || fetchedLyrics?.syncedLyrics || "";
  const syncedLyricLines = useMemo(() => parseSyncedLyrics(syncedLyrics), [syncedLyrics]);
  const activeLyricIndex = getActiveLyricIndex(syncedLyricLines, position);
  const lyrics = embeddedLyrics || (fetchedLyrics?.status === "ready" ? fetchedLyrics.lyrics ?? "" : "");
  const remoteSyncedLyricsActive = !embeddedSyncedLyrics &&
    !!fetchedLyrics?.syncedLyrics &&
    syncedLyricLines.length > 0;

  useEffect(() => {
    const requestIds = lyricsRequests.current;
    if (
      !expanded ||
      !current ||
      parseSyncedLyrics(trackSyncedLyrics(current)).length > 0 ||
      requestIds.has(current.id)
    ) return;
    if (remoteLyricsRef.current[current.id]) return;

    const waitMs = lrclibRetryAfter.current - Date.now();
    if (waitMs > 0) {
      const jitterMs = Math.floor(Math.random() * Math.min(waitMs * 0.3, 30_000));
      const timer = window.setTimeout(
        () => setLyricsRetryVersion((version) => version + 1),
        waitMs + jitterMs,
      );
      return () => window.clearTimeout(timer);
    }

    const trackId = current.id;
    const controller = new AbortController();
    requestIds.add(trackId);
    const setLyricsResult = (result: RemoteLyrics) => {
      remoteLyricsRef.current = { ...remoteLyricsRef.current, [trackId]: result };
      setRemoteLyrics(remoteLyricsRef.current);
    };
    setLyricsResult({ status: "loading" });

    void (async () => {
      try {
        const response = await fetch("/api/lyrics", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: current.title,
            artist: current.artist,
            album: current.album,
            duration: current.duration,
          }),
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json() as RemoteLyrics;
        if (response.status === 429 || response.status === 503) {
          const retryAfterSeconds = Number(response.headers.get("Retry-After")) || data.retryAfterSeconds || 1;
          lrclibRetryAfter.current = Math.max(
            lrclibRetryAfter.current,
            Date.now() + retryAfterSeconds * 1000,
          );
        }
        if (!response.ok) throw new Error(data.error ?? "Lyrics lookup failed.");
        setLyricsResult(data);
      } catch (error) {
        if (controller.signal.aborted) return;
        setLyricsResult({
          status: "error",
          error: error instanceof Error ? error.message : "Lyrics lookup failed.",
        });
      }
    })();

    return () => {
      controller.abort();
      if (remoteLyricsRef.current[trackId]?.status === "loading") {
        delete remoteLyricsRef.current[trackId];
        requestIds.delete(trackId);
      }
    };
  }, [current, expanded, lyricsRetryVersion]);

  useEffect(() => {
    if (!expanded || roomPanel !== "lyrics" || activeLyricIndex < 0) return;
    const scroller = lyricScrollerRef.current;
    const activeLine = activeLyricRef.current;
    if (!scroller || !activeLine) return;

    const scrollerRect = scroller.getBoundingClientRect();
    const lineRect = activeLine.getBoundingClientRect();
    const lineCenter = scroller.scrollTop + lineRect.top - scrollerRect.top + lineRect.height / 2;
    scroller.scrollTo({
      top: lineCenter - scroller.clientHeight / 2,
      behavior: "smooth",
    });
  }, [activeLyricIndex, current?.id, expanded, roomPanel]);

  const isFavorite = useCallback(
    (track: LocalTrack) => (track.id in favOverrides ? favOverrides[track.id] : track.favorite),
    [favOverrides],
  );

  const favorites = useMemo(() => tracks.filter(isFavorite), [tracks, isFavorite]);
  const dailyMixes = useMemo(() => buildDailyMixes(
    tracks,
    favorites.map((track) => track.id),
    history,
  ), [tracks, favorites, history]);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const storedToLocal = useCallback((stored: StoredTrack): LocalTrack => ({
    id: stored.id,
    slug: stored.id,
    title: stored.title,
    artist: stored.artist,
    album: stored.album,
    genre: stored.genre,
    duration: stored.duration,
    cover: stored.cover,
    tone: stored.tone,
    src: `device:${stored.id}`,
    plays: stored.plays,
    favorite: stored.favorite,
    isLocal: true,
    sourceUrl: stored.sourceUrl,
    metadata: stored.metadata ?? {},
    fileName: stored.fileName,
    size: stored.size,
    createdAt: new Date(stored.createdAt),
  }), []);

  const reloadDeviceTracks = useCallback(async () => {
    if (!deviceStorageAvailable()) return;
    try {
      const items = await listStoredTracks();
      for (const stored of items) {
        if (!blobUrls.current.has(stored.id) && stored.blob.size > 0) {
          blobUrls.current.set(stored.id, URL.createObjectURL(stored.blob));
        }
      }
      setDeviceTracks(items.filter((stored) => stored.blob.size > 0).map(storedToLocal));
    } catch { /* keep last known good state */ }
  }, [storedToLocal]);

  useEffect(() => {
    void requestDeviceStoragePersistence();
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const snapshot = readPlaybackSnapshot();
      if (snapshot) {
        setCurrentId(snapshot.trackId);
        activeTrackId.current = snapshot.trackId;
        setPosition(snapshot.position);
        setQueueOrder(snapshot.queueIds);
        setHistory(snapshot.history);
        setResumeSnapshot({ trackId: snapshot.trackId, position: snapshot.position });
      }
      setFavOverrides(loadFavorites());
      setVolume(loadVolume());
      setPlaybackRestored(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!playbackRestored) return;
    if (Date.now() - lastProgressWrite.current < 5000) return;
    lastProgressWrite.current = Date.now();
    try {
      window.localStorage.setItem(PLAYBACK_KEY, JSON.stringify({
        trackId: resumeSnapshot?.trackId ?? currentId,
        position: resumeSnapshot?.position ?? (audioRef.current?.currentTime ?? position),
        queueIds,
        history,
      } satisfies PlaybackSnapshot));
    } catch { /* local storage can be unavailable or full */ }
  }, [currentId, queueIds, history, resumeSnapshot, position, playbackRestored]);

  useEffect(() => {
    if (!deviceStorageAvailable()) return;
    let cancelled = false;
    listStoredTracks()
      .then((items) => {
        if (cancelled) return;
        for (const stored of items) {
          if (!blobUrls.current.has(stored.id) && stored.blob.size > 0) {
            blobUrls.current.set(stored.id, URL.createObjectURL(stored.blob));
          }
        }
        setDeviceTracks(items.filter((stored) => stored.blob.size > 0).map(storedToLocal));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [storedToLocal]);

  const resolveTrackSrc = useCallback(async (track: LocalTrack): Promise<string> => {
    if (!track.src.startsWith("device:")) return track.src;
    const id = track.src.slice("device:".length);
    const cached = blobUrls.current.get(id);
    if (cached) return cached;
    const stored = await getStoredTrack(id);
    if (!stored || stored.blob.size === 0) {
      throw new Error("Device audio blob is missing");
    }
    const url = URL.createObjectURL(stored.blob);
    blobUrls.current.set(id, url);
    return url;
  }, []);

  const refreshLibrary = useCallback(async () => {
    try {
      const data = (await fetch("/api/library").then((r) => r.json())) as LocalLibraryPayload;
      setLibrary(data);
      setPlaylists(data.playlists ?? []);
    } catch { /* keep last known good state */ }
  }, []);

  const refreshPlaylists = useCallback(async () => {
    try {
      const data = (await fetch("/api/playlists").then((r) => r.json())) as Playlist[];
      setPlaylists(data);
    } catch { /* keep last known good state */ }
  }, []);

  const createPlaylist = useCallback(async (name: string) => {
    if (!name.trim()) return;
    try {
      const data = await api<{ playlist: Playlist }>("/api/playlists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      setPlaylists((prev) => [...prev, data.playlist]);
      setShowCreatePlaylist(false);
      setCreatePlaylistName("");
      notify(`Playlist "${data.playlist.name}" created`);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Failed to create playlist");
    }
  }, [notify]);

  const updatePlaylist = useCallback(async (id: string, updates: Partial<Playlist>) => {
    try {
      const data = await api<{ playlist: Playlist }>(`/api/playlists/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      setPlaylists((prev) => prev.map((p) => (p.id === id ? data.playlist : p)));
      if (playlistDetail?.id === id) setPlaylistDetail(data.playlist);
      notify("Playlist updated");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Failed to update playlist");
    }
  }, []);

  const deletePlaylist = useCallback(async (id: string) => {
    try {
      await api(`/api/playlists/${id}`, { method: "DELETE" });
      setPlaylists((prev) => prev.filter((p) => p.id !== id));
      if (playlistDetail?.id === id) setPlaylistDetail(null);
      notify("Playlist deleted");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Failed to delete playlist");
    }
  }, []);

  const openPlaylistDetail = useCallback(async (id: string) => {
    try {
      const data = await api<Playlist>(`/api/playlists/${id}`);
      setPlaylistDetail(data);
      setView("playlists");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Failed to load playlist");
    }
  }, []);

  const playById = useCallback(async (id: string, startAt = 0, queueOverride?: string[]) => {
    const track = tracks.find((t) => t.id === id);
    const audio = audioRef.current;
    if (!track || !audio) return;

    try {
      if (track.src.startsWith("device:")) {
        const deviceId = track.src.slice("device:".length);
        const cached = blobUrls.current.get(deviceId);
        audio.src = cached ?? await resolveTrackSrc(track);
      } else {
        audio.src = track.src;
      }
    } catch {
      notify("Playback unavailable for this track");
      return;
    }
    if (queueOverride) setQueueOrder(queueOverride.filter((queueId) => tracks.some((item) => item.id === queueId)));
    pendingSeek.current = Math.max(0, startAt);
    activeTrackId.current = id;
    setCurrentId(id);
    setResumeSnapshot(null);
    setExpanded(true);
    setPosition(0);
    setDuration(track.duration);
    audio.load();

    try {
      await audio.play();
    } catch {
      notify("Playback blocked · press play again");
    }
  }, [tracks, resolveTrackSrc, notify]);

  const selectTrack = useCallback((id: string) => {
    const nextQueue = [id, ...queueIds.filter((queueId) => queueId !== id)];
    void playById(id, 0, nextQueue);
  }, [queueIds, playById]);

  const playNext = useCallback((id: string) => {
    if (!tracks.some((track) => track.id === id)) return;
    setQueueOrder(insertQueueItemNext(queueIds, currentId, id));
    notify("Added to play next");
  }, [tracks, queueIds, currentId, notify]);

  const reorderQueue = useCallback((fromIndex: number, toIndex: number) => {
    setQueueOrder(moveQueueItem(queueIds, fromIndex, toIndex));
  }, [queueIds]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = muted ? 0 : Math.min(1, volume);
  }, [volume, muted]);

  const setVolumePersist = useCallback((value: number) => {
    setVolume(value);
    try { window.localStorage.setItem(VOLUME_KEY, String(value)); } catch { /* storage full/blocked */ }
  }, []);

  const playPlaylist = useCallback((trackIds: string[]) => {
    if (trackIds.length === 0) return;
    const playlistQueue = trackIds.filter((id) => tracks.some((track) => track.id === id));
    const firstId = playlistQueue[0];
    if (firstId) playById(firstId, 0, playlistQueue);
  }, [tracks, playById]);

  const nextTrack = useCallback((auto = false) => {
    const index = queueIds.indexOf(currentId);
    let next: string | null = null;

    if (repeat === "one") {
      next = currentId;
    } else if (shuffle) {
      const options = queueIds.filter((id) => id !== currentId);
      if (options.length > 0) {
        next = options[Math.floor(Math.random() * options.length)] ?? null;
      }
    } else if (index >= 0 && index < queueIds.length - 1) {
      next = queueIds[index + 1];
    } else if (repeat === "all") {
      next = queueIds[0] ?? null;
    }

    if (next === null) {
      if (auto) { audioRef.current?.pause(); notify("End of queue"); }
      return;
    }
    playById(next);
  }, [queueIds, currentId, shuffle, repeat, playById, notify]);

  const prevTrack = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 4) { audio.currentTime = 0; setPosition(0); return; }
    const index = queueIds.indexOf(currentId);
    const prev = index > 0 ? queueIds[index - 1] : queueIds[queueIds.length - 1];
    if (prev !== undefined) playById(prev);
  }, [queueIds, currentId, playById]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      if (!audio.src) { playById(currentId); return; }
      audio.play().catch(() => notify("Playback unavailable for this source"));
    } else {
      audio.pause();
    }
  }, [currentId, playById, notify]);

  const seek = useCallback((value: number) => {
    const audio = audioRef.current;
    if (audio) audio.currentTime = value;
    setPosition(value);
  }, []);

  const toggleFavorite = useCallback((id: string) => {
    const track = tracks.find((t) => t.id === id);
    if (!track) return;
    const value = !isFavorite(track);
    const next = { ...favOverrides, [id]: value };
    setFavOverrides(next);
    try { window.localStorage.setItem(FAV_KEY, JSON.stringify(next)); } catch { /* storage full/blocked */ }
    if (track.src.startsWith("device:")) {
      void getStoredTrack(id).then((stored) => {
        if (stored) return saveStoredTrack({ ...stored, favorite: value });
      }).catch(() => {});
    }
  }, [tracks, favOverrides, isFavorite]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (event.code === "Space") { event.preventDefault(); togglePlay(); }
      else if (event.code === "ArrowRight") { event.preventDefault(); seek((audioRef.current?.currentTime ?? 0) + 10); }
      else if (event.code === "ArrowLeft") { event.preventDefault(); seek((audioRef.current?.currentTime ?? 0) - 10); }
      else if (event.key.toLowerCase() === "m") setMuted((v) => !v);
      else if (event.key.toLowerCase() === "s") setShuffle((v) => !v);
      else if (event.key.toLowerCase() === "f") toggleFavorite(currentId);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlay, seek, currentId]);

  const deleteTrack = useCallback(async (id: string) => {
    let deletedFromDevice = false;
    if (deviceTracks.some((t) => t.id === id)) {
      try {
        await deleteStoredTrack(id);
        const url = blobUrls.current.get(id);
        if (url) { URL.revokeObjectURL(url); blobUrls.current.delete(id); }
        setDeviceTracks((prev) => prev.filter((t) => t.id !== id));
        deletedFromDevice = true;
      } catch {
        notify("Failed to delete track");
        return;
      }
    }
    try {
      await api(`/api/tracks/${id}`, { method: "DELETE" });
      await refreshLibrary();
      notify(deletedFromDevice ? "Track deleted from device and folder" : "Track deleted");
    } catch {
      if (deletedFromDevice) {
        await refreshLibrary();
        notify("Track deleted from device");
      } else {
        notify("Failed to delete track");
      }
    }
  }, [deviceTracks, notify, refreshLibrary]);

  const runImportSearch = useCallback(async (override?: string, category = searchCategory) => {
    const q = (override ?? importQuery).trim();
    if (q.length < 2) { notify("Type at least 2 characters to search"); return; }
    if (category === "playlists") {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    setSearchResults(null);
    try {
      const kind = category === "videos" ? "video" : "song";
      const data = await api<{ results: SearchResult[] }>(`/api/search?q=${encodeURIComponent(q)}&kind=${kind}`);
      setSearchResults(data.results ?? []);
      if (!data.results?.length) notify("No matches found — try another query");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Search failed");
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  }, [importQuery, notify, searchCategory]);

  const importTrack = useCallback(async (url: string) => {
    if (!url || importing.includes(url)) return;
    if (tracks.some((t) => t.sourceUrl === url)) {
      notify("This track is already in your library");
      return;
    }
    setImporting((prev) => [...prev, url]);
    try {
      const data = await api<{ track: LocalTrack; remote?: boolean }>("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });

      if (deviceStorageAvailable()) {
        try {
          const response = await fetch(data.track.src);
          if (!response.ok) throw new Error(`Audio fetch failed (${response.status})`);
          const blob = await response.blob();
          if (blob.size === 0 || /^(application\/json|text\/html)/i.test(blob.type)) {
            throw new Error("Downloaded audio is empty or invalid");
          }
          const stored: StoredTrack = {
            id: data.track.id,
            fileName: data.track.fileName,
            mime: blob.type || (
              data.track.fileName.toLowerCase().endsWith(".mp3") ? "audio/mpeg" : "audio/mp4"
            ),
            blob,
            title: data.track.title,
            artist: data.track.artist,
            album: data.track.album,
            genre: data.track.genre,
            duration: data.track.duration,
            cover: data.track.cover,
            tone: data.track.tone,
            sourceUrl: data.track.sourceUrl || url,
            size: blob.size,
            metadata: data.track.metadata ?? {},
            createdAt: new Date().toISOString(),
            favorite: false,
            plays: 0,
          };
          await saveStoredTrack(stored);
          const verified = await getStoredTrack(stored.id);
          if (!verified || verified.blob.size === 0) {
            throw new Error("Device storage verification failed");
          }
          if (!data.remote) {
            await api(`/api/tracks/${data.track.id}`, { method: "DELETE" }).catch(() => {});
          }
          await reloadDeviceTracks();
        } catch (error) {
          if (data.remote) {
            const detail = error instanceof Error ? `: ${error.message}` : "";
            throw new Error(`Download could not be saved on this device${detail}`);
          }
          await refreshLibrary();
          notify("Device storage unavailable — the download remains in the server music folder");
          return;
        }
      } else {
        if (data.remote) {
          throw new Error("This browser cannot store downloads locally; use a browser with IndexedDB support");
        }
        await refreshLibrary();
      }
      notify(`"${data.track.title}" imported`);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Import failed");
    } finally {
      setImporting((prev) => prev.filter((item) => item !== url));
    }
  }, [importing, notify, refreshLibrary, reloadDeviceTracks, tracks]);

  const submitImportUrl = useCallback(() => {
    const value = importUrl.trim();
    if (!value) return;
    if (/^https?:\/\//i.test(value)) {
      importTrack(value);
    } else {
      setImportQuery(value);
      runImportSearch(value);
    }
  }, [importUrl, importTrack, runImportSearch]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return tracks.filter((track) => {
      return !term || `${track.title} ${track.artist} ${track.album}`.toLowerCase().includes(term);
    });
  }, [tracks, query]);

  const filteredPlaylists = useMemo(() => {
    const term = importQuery.trim().toLowerCase();
    return playlists.filter((playlist) => !term || `${playlist.name} ${playlist.description}`.toLowerCase().includes(term));
  }, [playlists, importQuery]);

  const onTimeUpdate = () => {
    const audio = audioRef.current;
    if (!audio) return;
    setPosition(audio.currentTime);
    const elapsed = audio.currentTime - lastAudioTime.current;
    if (elapsed > 0 && elapsed <= 4 && historyEntryId.current) {
      const activeId = historyEntryId.current;
      setHistory((entries) => entries.map((entry) => entry.playedAt === activeId
        ? { ...entry, listenedSeconds: entry.listenedSeconds + elapsed }
        : entry));
    }
    lastAudioTime.current = audio.currentTime;
    if (Date.now() - lastProgressWrite.current >= 5000 && playbackRestored) {
      lastProgressWrite.current = Date.now();
      try {
        window.localStorage.setItem(PLAYBACK_KEY, JSON.stringify({
          trackId: activeTrackId.current,
          position: audio.currentTime,
          queueIds,
          history,
        } satisfies PlaybackSnapshot));
      } catch { /* local storage can be unavailable or full */ }
    }
  };

  const onPlaybackStart = () => {
    setPlaying(true);
    const trackId = activeTrackId.current || currentId;
    if (!trackId) return;
    const playedAt = `${trackId}-${Date.now()}`;
    historyEntryId.current = playedAt;
    lastAudioTime.current = audioRef.current?.currentTime ?? 0;
    setHistory((entries) => [
      { trackId, playedAt, listenedSeconds: 0 },
      ...entries,
    ].slice(0, 2000));
  };

  const onPlaybackPause = () => {
    setPlaying(false);
    const audio = audioRef.current;
    if (!audio || !currentId || activeTrackId.current !== currentId) return;
    const snapshot = { trackId: currentId, position: audio.currentTime };
    setResumeSnapshot(snapshot);
    try {
      window.localStorage.setItem(PLAYBACK_KEY, JSON.stringify({
        ...snapshot,
        queueIds,
        history,
      } satisfies PlaybackSnapshot));
    } catch { /* local storage can be unavailable or full */ }
  };

  const onEnded = () => {
    if (repeat === "one") {
      const audio = audioRef.current;
      if (audio) { audio.currentTime = 0; audio.play().catch(() => {}); }
      return;
    }
    pendingSeek.current = 0;
    nextTrack(true);
  };

  const resumeLastTrack = () => {
    if (!resumeSnapshot) return;
    if (!tracks.some((track) => track.id === resumeSnapshot.trackId)) {
      notify("The track from your last session is no longer available");
      setResumeSnapshot(null);
      return;
    }
    void playById(resumeSnapshot.trackId, resumeSnapshot.position, queueIds);
  };

  const openMusicFolder = async () => {
    try {
      const response = await fetch("/api/open-folder", { method: "POST" });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not open folder");
      notify("Opening music folder...");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not open folder");
    }
  };

  const renderTrackTable = (list: LocalTrack[], emptyMessage = "No tracks yet. Import some music!") => (
    <div className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[#0e1016]/80">
      <div className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 border-b border-white/[0.06] px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/35 md:grid-cols-[28px_minmax(0,1fr)_80px_auto]">
        <span>#</span><span>Title</span><span className="hidden md:block">Album</span><span className="text-right">Time</span>
      </div>
      {list.length === 0 && (
        <div className="px-5 py-12 text-center text-sm text-white/40">{emptyMessage}</div>
      )}
      {list.map((track, index) => {
        const active = track.id === current?.id;
        return (
          <div key={track.id} className={`group relative grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 border-b border-white/[0.04] px-4 py-2.5 transition-colors last:border-0 hover:bg-white/[0.045] md:grid-cols-[28px_minmax(0,1fr)_80px_auto] ${active ? "bg-white/[0.035]" : ""}`}>
            <button type="button" onClick={() => active ? togglePlay() : selectTrack(track.id)} className="flex h-7 w-7 items-center justify-center text-xs text-white/35 hover:text-acid" aria-label={`Play ${track.title}`}>
              <span className="group-hover:hidden">{active && playing ? "▶" : String(index + 1).padStart(2, "0")}</span>
              <span className="hidden group-hover:block">{active && playing ? "❚❚" : "▶"}</span>
            </button>
            <button type="button" className="flex min-w-0 items-center gap-3 text-left" onClick={() => active ? togglePlay() : selectTrack(track.id)}>
              <div className="h-10 w-10 shrink-0 rounded-lg bg-gradient-to-br from-white/10 to-white/5 flex items-center justify-center text-acid">
                {track.cover ? (
                  <img src={track.cover} alt="" className="h-10 w-10 rounded-lg object-cover" />
                ) : (
                  <Icon name="music" size={16} />
                )}
              </div>
              <div className="min-w-0">
                <div className={`truncate text-[13px] font-semibold ${active ? "text-acid" : "text-white/90"}`}>{track.title}</div>
                <div className="truncate text-[11px] text-white/40">{track.artist}</div>
              </div>
            </button>
            <span className="hidden truncate text-[12px] text-white/45 md:block">{track.album}</span>
            <div className="flex items-center justify-end gap-1">
              <span className="mr-1 text-[12px] tabular-nums text-white/40">{formatTime(track.duration)}</span>
              <button type="button" onClick={() => playNext(track.id)} aria-label={`Play ${track.title} next`} title="Play next" className="rounded-lg p-2 text-white/25 hover:text-acid">
                <Icon name="skipForward" size={14} />
              </button>
              <button type="button" onClick={() => toggleFavorite(track.id)} aria-label="Toggle favorite" className={`rounded-lg p-2 transition ${isFavorite(track) ? "text-acid" : "text-white/25 hover:text-white"}`}>
                <Icon name="heart" size={14} />
              </button>
              <button type="button" onClick={() => deleteTrack(track.id)} aria-label="Delete" className="rounded-lg p-1.5 text-white/25 hover:text-coral">
                <Icon name="trash" size={14} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );

  function renderLibrary() {
    const content = (
      <div className="rise space-y-7">
        <section className="noise relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#141820] px-6 py-7 md:px-9 md:py-9">
          <div className="absolute -right-16 -top-24 h-72 w-72 rounded-full bg-acid/20 blur-[100px]" />
          <div className="relative">
            <div className="inline-flex items-center gap-2 rounded-full border border-acid/25 bg-acid/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-acid">
              <Icon name="zap" size={12} /> Local-first music player
            </div>
            <h1 className="text-balance mt-4 text-[clamp(2rem,4.2vw,3.4rem)] font-bold leading-[1.02] tracking-[-0.045em] text-white">
              Your music,<br /><span className="text-acid">on your terms.</span>
            </h1>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-white/50">
              Downloads are stored on this device — no database, no cloud. Just you and your tunes.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button className="btn-primary flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold disabled:opacity-40" disabled={tracks.length === 0} onClick={() => playPlaylist(tracks.map((track) => track.id))}>
                <Icon name="play" size={14} /> Play all
              </button>
              <button className="btn-ghost flex items-center gap-2 rounded-full border border-white/15 px-5 py-2.5 text-xs font-semibold text-white/80" onClick={openMusicFolder}>
                <Icon name="folder" size={14} /> Open folder
              </button>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {[
            { icon: "disc" as IconName, label: "Tracks", value: String(stats.libraryCount), tone: "#8b5cf6" },
            { icon: "download" as IconName, label: "Size", value: formatBytes(stats.totalSize), tone: "#ff8a5b" },
            { icon: "heart" as IconName, label: "Favorites", value: String(favorites.length), tone: "#e77ad9" },
          ].map((stat) => (
            <div key={stat.label} className="panel rounded-2xl px-4 py-4">
              <div className="flex items-center justify-between text-white/40">
                <span className="text-[10px] font-semibold uppercase tracking-[0.13em]">{stat.label}</span>
                <Icon name={stat.icon} size={15} style={{ color: stat.tone } as CSSProperties} />
              </div>
              <div className="mt-3 text-2xl font-bold tracking-tight text-white">{stat.value}</div>
            </div>
          ))}
        </div>

        <section>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">Your collection</p>
              <h2 className="mt-1 text-xl font-bold tracking-tight">All tracks</h2>
            </div>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search..."
              className="h-9 w-48 rounded-xl border border-white/10 bg-black/30 px-3 text-sm outline-none placeholder:text-white/25 focus:border-acid/50"
            />
          </div>
          {renderTrackTable(filtered)}
        </section>
      </div>
    );
    return content;
  }

  /* eslint-disable @next/next/no-img-element */
  function renderImport() {
    const content = (
      <div className="rise space-y-6">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">yt-dlp powered</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight">Import music</h2>
          <p className="mt-2 max-w-xl text-sm text-white/45">Paste any supported URL — downloads are saved to this device&rsquo;s storage.</p>
        </div>

        <div className="panel rounded-2xl p-5">
          <div className="mb-4 flex items-center gap-2 text-sm font-bold"><Icon name="download" size={16} className="text-acid" /> From a link</div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submitImportUrl()}
              placeholder="Paste a YouTube, SoundCloud, Bandcamp URL or search..."
              className="h-11 flex-1 rounded-xl border border-white/10 bg-black/30 px-4 text-sm outline-none placeholder:text-white/25 focus:border-acid/50"
            />
            <button
              onClick={submitImportUrl}
              disabled={!importUrl.trim() || importing.includes(importUrl.trim())}
              className="btn-primary flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold disabled:opacity-40"
            >
              {importing.includes(importUrl.trim()) ? <Icon name="activity" size={14} /> : <Icon name="download" size={14} />}
              {importing.includes(importUrl.trim()) ? "Fetching..." : "Fetch"}
            </button>
          </div>
        </div>

        <div className="panel rounded-2xl p-5">
          <div className="mb-4 flex items-center gap-2 text-sm font-bold"><Icon name="search" size={16} className="text-violet" /> Search</div>
          <div className="mb-4 flex w-fit gap-1 rounded-full bg-black/30 p-1">
            {(["songs", "videos", "playlists"] as const).map((category) => (
              <button
                key={category}
                onClick={() => {
                  setSearchCategory(category);
                  setSearchResults(null);
                  if (category !== "playlists" && importQuery.trim().length >= 2) void runImportSearch(importQuery, category);
                }}
                className={`rounded-full px-4 py-2 text-[11px] font-bold capitalize transition ${searchCategory === category ? "bg-white text-black" : "text-white/45 hover:text-white"}`}
              >
                {category}
              </button>
            ))}
          </div>
          <p className="mb-3 text-[11px] text-white/35">
            {searchCategory === "playlists"
              ? "Search playlists saved in your library."
              : searchCategory === "videos"
                ? "Search YouTube for music videos."
                : "Search YouTube for songs and audio."}
          </p>
          <div className="flex gap-2">
            <input
              value={importQuery}
              onChange={(e) => setImportQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && runImportSearch(importQuery, searchCategory)}
              placeholder={searchCategory === "playlists" ? "Search your playlists..." : "Song, artist..."}
              className="h-11 flex-1 rounded-xl border border-white/10 bg-black/30 px-4 text-sm outline-none placeholder:text-white/25 focus:border-violet/60"
            />
            <button onClick={() => runImportSearch(importQuery, searchCategory)} disabled={searching} className="btn-ghost flex items-center gap-2 rounded-xl border border-white/15 px-4 text-xs font-semibold text-white/75 disabled:opacity-40">
              {searching ? <Icon name="activity" size={13} /> : <Icon name="search" size={13} />} {searching ? "Searching..." : "Search"}
            </button>
          </div>

          {searchCategory === "playlists" && importQuery.trim().length >= 2 && (
            <div className="mt-4 space-y-2">
              {filteredPlaylists.length === 0 && <div className="py-8 text-center text-sm text-white/35">No matching playlists in your library.</div>}
              {filteredPlaylists.map((playlist) => (
                <div key={playlist.id} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                  <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-white/10">
                    {playlist.cover ? <img src={playlist.cover} alt="" className="h-full w-full object-cover" /> : <Icon name="list" size={17} className="text-white/45" />}
                  </div>
                  <button onClick={() => openPlaylistDetail(playlist.id)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-[13px] font-semibold">{playlist.name}</span>
                    <span className="block text-[11px] text-white/40">{playlist.trackIds.length} tracks</span>
                  </button>
                  <button onClick={() => playPlaylist(playlist.trackIds)} className="btn-ghost rounded-full border border-acid/30 p-2 text-acid" aria-label={`Play ${playlist.name}`}>
                    <Icon name="play" size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {searchCategory !== "playlists" && searchResults !== null && (
            <div className="mt-4 space-y-2">
              {searchResults.length === 0 && <div className="py-8 text-center text-sm text-white/35">No results.</div>}
              {searchResults.map((result) => {
                const busy = importing.includes(result.url);
                return (
                  <div key={result.id} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 transition hover:border-white/[0.12]">
                    <div className="h-12 w-12 shrink-0 rounded-lg bg-white/10 flex items-center justify-center overflow-hidden">
                      {result.thumbnail ? (
                        <img src={result.thumbnail} alt="" className="h-12 w-12 object-cover" />
                      ) : (
                        <Icon name="music" size={16} className="text-white/40" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-white/90">{result.title}</div>
                      <div className="truncate text-[11px] text-white/40">{result.channel}{result.duration > 0 ? ` · ${formatTime(result.duration)}` : ""}</div>
                    </div>
                    <button
                      onClick={() => importTrack(result.url)}
                      disabled={busy}
                      className="btn-ghost flex shrink-0 items-center gap-1.5 rounded-full border border-acid/30 px-3.5 py-1.5 text-[11px] font-semibold text-acid transition hover:bg-acid/10 disabled:opacity-40"
                    >
                      {busy ? <Icon name="activity" size={12} /> : <Icon name="download" size={12} />}
                      {busy ? "Importing..." : "Import"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-acid/20 bg-acid/5 px-4 py-3 text-center">
          <p className="text-sm text-white/70">Downloads are saved to: <span className="font-mono text-acid">this device&rsquo;s storage</span></p>
        </div>
      </div>
    );
    return content;
  }
  /* eslint-enable @next/next/no-img-element */

  function renderDownloads() {
    const content = (
      <div className="rise space-y-6">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">Your music folder</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight">Local Files</h2>
          <p className="mt-2 max-w-xl text-sm text-white/45">
            All your music is stored on this device. No cloud, no database — just files in local storage.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="panel rounded-2xl p-5">
            <div className="flex items-center justify-between text-white/40">
              <span className="text-[10px] uppercase tracking-widest">Location</span>
              <Icon name="folder" size={16} className="text-acid" />
            </div>
            <div className="mt-3 text-lg font-bold font-mono text-white">Device storage</div>
            <div className="mt-3 text-[11px] text-white/35">Files persist in this browser&rsquo;s storage (IndexedDB).</div>
          </div>
          <div className="panel rounded-2xl p-5">
            <div className="flex items-center justify-between text-white/40">
              <span className="text-[10px] uppercase tracking-widest">Total size</span>
              <Icon name="database" size={16} className="text-violet" />
            </div>
            <div className="mt-3 text-3xl font-bold">{formatBytes(stats.totalSize)}</div>
            <div className="mt-1 text-[11px] text-white/35">{stats.libraryCount} tracks</div>
          </div>
        </div>
        {renderTrackTable(tracks)}
      </div>
    );
    return content;
  }

  function renderSettings() {
    const content = (
      <div className="rise space-y-6">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">Control room</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight">Settings</h2>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="panel rounded-2xl p-5">
            <div className="mb-4 flex items-center gap-2 text-sm font-bold"><Icon name="layers" size={16} className="text-acid" /> 3-Tier Architecture</div>
            {[
              { icon: "monitor" as IconName, name: "Presentation", detail: "Next.js + React", color: "#8b5cf6" },
              { icon: "server" as IconName, name: "Application", detail: "API Routes + yt-dlp", color: "#9b7bff" },
              { icon: "folder" as IconName, name: "Data", detail: "Device storage (IndexedDB)", color: "#63d6ff" },
            ].map((tier, i) => (
              <div key={tier.name} className="flex items-start gap-3 py-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10" style={{ color: tier.color, background: `${tier.color}14` }}>
                  <Icon name={tier.icon} size={17} />
                </div>
                <div>
                  <div className="text-[13px] font-semibold">{tier.name}</div>
                  <div className="text-[11px] text-white/40">{tier.detail}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="panel rounded-2xl p-5">
            <div className="mb-4 flex items-center gap-2 text-sm font-bold"><Icon name="zap" size={16} className="text-coral" /> Keyboard shortcuts</div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-[11px]">
              {[["Space", "Play / pause"], ["← →", "Seek"], ["M", "Mute"], ["S", "Shuffle"], ["F", "Favorite"]].map(([key, label]) => (
                <div key={key} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="text-white/45">{label}</span>
                  <kbd className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-white/70">{key}</kbd>
                </div>
              ))}
            </div>
          </div>
          <div className="panel rounded-2xl p-5 lg:col-span-2">
            <div className="mb-4 flex items-center gap-2 text-sm font-bold"><Icon name="info" size={16} className="text-sky-300" /> About</div>
            <p className="text-[12px] leading-relaxed text-white/45">
              Muzic is a local-first music player. Downloads are powered by yt-dlp and saved to this device&rsquo;s storage.
              No database, no cloud sync — just you and your music.
            </p>
            <div className="mt-4 rounded-xl border border-acid/20 bg-acid/[0.06] px-3 py-3 text-center">
              <div className="text-[13px] font-black tracking-tight text-acid">Muzic</div>
              <div className="mt-0.5 text-[9px] font-semibold uppercase tracking-[0.24em] text-white/40">Local-first music player</div>
            </div>
            <p className="mt-3 text-center text-[10px] uppercase tracking-[0.18em] text-white/30">
              Crafted by <span className="text-white/50">NyuysoniTechHub</span> · LeeDev
            </p>
          </div>
        </div>
      </div>
    );
    return content;
  }

  function renderPlaylists() {
    const content = (
      <div className="rise space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">Your collections</p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight">Playlists</h2>
          </div>
          <button
            onClick={() => setShowCreatePlaylist(true)}
            className="btn-primary flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold"
          >
            <Icon name="plus" size={14} /> New playlist
          </button>
        </div>

        {playlists.length === 0 && (
          <div className="panel rounded-2xl p-8 text-center">
            <Icon name="list" size={32} className="mx-auto text-white/20" />
            <p className="mt-3 text-sm text-white/40">No playlists yet. Create one or import a playlist URL from the Import tab.</p>
          </div>
        )}

        {playlists.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {playlists.map((playlist) => (
              <button
                key={playlist.id}
                onClick={() => openPlaylistDetail(playlist.id)}
                className="panel rounded-2xl p-5 text-left transition hover:border-acid/30 hover:bg-white/[0.02]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <div className="h-10 w-10 shrink-0 rounded-lg bg-gradient-to-br from-white/10 to-white/5 flex items-center justify-center text-acid">
                        {playlist.cover ? (
                          <img src={playlist.cover} alt="" className="h-10 w-10 rounded-lg object-cover" />
                        ) : (
                          <Icon name="list" size={16} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-white">{playlist.name}</div>
                        {playlist.description && (
                          <div className="truncate text-[11px] text-white/40">{playlist.description}</div>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-white/35">
                    <Icon name="disc" size={12} />
                    <span>{playlist.trackIds.length} tracks</span>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <button
                    onClick={(e) => { e.stopPropagation(); playPlaylist(playlist.trackIds); }}
                    className="btn-primary flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold"
                  >
                    <Icon name="play" size={12} /> Play all
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); deletePlaylist(playlist.id); }}
                    className="rounded-lg p-1.5 text-white/25 hover:text-coral"
                    aria-label="Delete playlist"
                  >
                    <Icon name="trash" size={12} />
                  </button>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
    return content;
  }

  function renderPlaylistDetail() {
    if (!playlistDetail) return renderPlaylists();

    const playlistTracks = playlistDetail.trackIds
      .map((id) => tracks.find((t) => t.id === id))
      .filter((t): t is LocalTrack => !!t);

    const content = (
      <div className="rise space-y-6">
        <button
          onClick={() => { setPlaylistDetail(null); setView("playlists"); }}
          className="btn-ghost flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-[11px] font-semibold text-white/60 hover:text-white/90"
        >
          <Icon name="chevronDown" size={14} /> Back to playlists
        </button>

        <div className="flex flex-col md:flex-row gap-6">
          <div className="h-64 w-64 md:h-80 md:w-80 shrink-0 rounded-2xl overflow-hidden relative">
            {playlistDetail.cover ? (
              <img src={playlistDetail.cover} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="h-full w-full bg-gradient-to-br from-acid/20 to-violet/20 flex items-center justify-center">
                <Icon name="list" size={48} className="text-acid/50" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/10 to-transparent" />
            <div className="absolute bottom-0 left-0 right-0 p-5">
              <div className="inline-flex items-center gap-2 rounded-full border border-acid/25 bg-acid/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-acid">
                <Icon name="list" size={12} /> Playlist
              </div>
              <h2 className="mt-3 text-2xl md:text-3xl font-bold tracking-tight text-white truncate">{playlistDetail.name}</h2>
              {playlistDetail.description && (
                <p className="mt-2 text-sm text-white/45">{playlistDetail.description}</p>
              )}
              <div className="mt-3 flex items-center gap-4 text-[11px] text-white/35">
                <span className="flex items-center gap-1"><Icon name="disc" size={12} /> {playlistDetail.trackIds.length} tracks</span>
                <span className="flex items-center gap-1"><Icon name="clock" size={12} /> {formatTime(playlistTracks.reduce((sum, t) => sum + t.duration, 0))}</span>
              </div>
            </div>
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <h3 className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">Tracks</h3>
              <button
                onClick={() => playPlaylist(playlistDetail.trackIds)}
                className="btn-primary flex items-center gap-1.5 rounded-full px-4 py-2 text-[11px] font-bold"
              >
                <Icon name="play" size={13} /> Play all
              </button>
            </div>
            {playlistTracks.length === 0 && (
              <div className="panel rounded-2xl p-8 text-center mt-4">
                <Icon name="disc" size={32} className="mx-auto text-white/20" />
                <p className="mt-3 text-sm text-white/40">No tracks from this playlist are in your library yet.</p>
              </div>
            )}
            {playlistTracks.length > 0 && (
              <div className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[#0e1016]/80 mt-4">
                <div className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 border-b border-white/[0.06] px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/35 md:grid-cols-[28px_minmax(0,1fr)_80px_auto]">
                  <span>#</span><span>Title</span><span className="hidden md:block">Album</span><span className="text-right">Time</span>
                </div>
                {playlistTracks.map((track, index) => {
                  const active = track.id === current?.id;
                  return (
                    <div key={track.id} className={`group relative grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 border-b border-white/[0.04] px-4 py-2.5 transition-colors last:border-0 hover:bg-white/[0.045] md:grid-cols-[28px_minmax(0,1fr)_80px_auto] ${active ? "bg-white/[0.035]" : ""}`}>
                      <button type="button" onClick={() => active ? togglePlay() : playById(track.id)} className="flex h-7 w-7 items-center justify-center text-xs text-white/35 hover:text-acid" aria-label={`Play ${track.title}`}>
                        <span className="group-hover:hidden">{active && playing ? "▶" : String(index + 1).padStart(2, "0")}</span>
                        <span className="hidden group-hover:block">{active && playing ? "❚❚" : "▶"}</span>
                      </button>
                      <div className="flex min-w-0 items-center gap-3" onDoubleClick={() => playById(track.id)}>
                        <div className="h-10 w-10 shrink-0 rounded-lg bg-gradient-to-br from-white/10 to-white/5 flex items-center justify-center text-acid">
                          {track.cover ? (
                            <img src={track.cover} alt="" className="h-10 w-10 rounded-lg object-cover" />
                          ) : (
                            <Icon name="music" size={16} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className={`truncate text-[13px] font-semibold ${active ? "text-acid" : "text-white/90"}`}>{track.title}</div>
                          <div className="truncate text-[11px] text-white/40">{track.artist}</div>
                        </div>
                      </div>
                      <span className="hidden truncate text-[12px] text-white/45 md:block">{track.album}</span>
                      <div className="flex items-center justify-end gap-1">
                        <span className="mr-1 text-[12px] tabular-nums text-white/40">{formatTime(track.duration)}</span>
                        <button type="button" onClick={() => toggleFavorite(track.id)} aria-label="Toggle favorite" className={`rounded-lg p-2 transition ${isFavorite(track) ? "text-acid" : "text-white/25 hover:text-white"}`}>
                          <Icon name="heart" size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
    return content;
  }

  /* eslint-disable @next/next/no-img-element */
  function renderListeningRoom() {
    if (!current) return renderLibrary();

    const activeQueueIndex = queueIds.indexOf(current.id);
    const nextInQueue = queueIds
      .map((id, index) => ({ track: tracks.find((track) => track.id === id), index }))
      .filter((item): item is { track: LocalTrack; index: number } =>
        !!item.track && item.index > activeQueueIndex,
      );
    const recentTracks = listeningSummary.recentIds
      .map((id) => tracks.find((track) => track.id === id))
      .filter((track): track is LocalTrack => !!track);
    return (
      <div className="relative -mx-4 -my-6 min-h-full overflow-hidden md:-mx-8 md:-my-8">
        <div
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            background: current.cover
              ? `linear-gradient(180deg, ${current.tone}66 0%, #08090c 68%), url("${current.cover}") center 15% / cover`
              : `radial-gradient(ellipse at 50% 0%, ${current.tone}70 0%, #08090c 70%)`,
            filter: "saturate(.8)",
          }}
        />
        <div className="relative min-h-full space-y-8 px-4 py-5 md:px-8 md:py-7">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/55">Now playing</p>
              <p className="mt-1 truncate text-sm font-semibold text-white/90">{current.title}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {resumeSnapshot && !playing && (
                <button onClick={resumeLastTrack} className="btn-ghost flex items-center gap-2 rounded-full border border-white/15 px-3 py-2 text-[11px] font-semibold">
                  <Icon name="play" size={13} /> Resume
                </button>
              )}
              <button onClick={() => setExpanded(false)} className="btn-ghost flex items-center gap-2 rounded-full border border-white/15 px-3 py-2 text-[11px] font-semibold text-white/75" aria-label="Collapse player">
                <Icon name="chevronDown" size={14} /> Back to library
              </button>
            </div>
          </div>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
            <section className="flex min-w-0 flex-col items-center rounded-3xl border border-white/10 bg-black/15 px-5 py-6 backdrop-blur-md md:px-10 md:py-8">
              <div className="w-full max-w-[min(72vw,390px)] overflow-hidden rounded-2xl bg-white/5 shadow-[0_28px_90px_rgba(0,0,0,.45)] ring-1 ring-white/10">
                {current.cover ? (
                  <img src={current.cover} alt={`${current.title} cover`} className="aspect-square w-full object-cover" />
                ) : (
                  <div className="flex aspect-square w-full items-center justify-center" style={{ background: `linear-gradient(145deg, ${current.tone}, #17131d)` }}>
                    <Icon name="music" size={76} className="text-white/75" />
                  </div>
                )}
              </div>

              <div className="mt-6 flex w-full max-w-2xl items-center gap-4">
                <div className="min-w-0 flex-1">
                  <h1 className="truncate text-2xl font-black tracking-tight md:text-3xl">{current.title}</h1>
                  <p className="mt-1 truncate text-sm text-white/60">{current.artist}{current.album ? ` · ${current.album}` : ""}</p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleFavorite(current.id)}
                  aria-label={isFavorite(current) ? "Remove from favorites" : "Add to favorites"}
                  className={`rounded-full p-3 transition ${isFavorite(current) ? "text-acid" : "text-white/55 hover:text-white"}`}
                >
                  <Icon name="heart" size={21} />
                </button>
              </div>

              <div className="mt-6 w-full max-w-2xl">
                <input
                  type="range"
                  className="progress-range w-full"
                  min={0}
                  max={duration || 1}
                  step={0.1}
                  value={Math.min(position, duration || position)}
                  onChange={(event) => seek(Number(event.target.value))}
                  aria-label="Seek through track"
                />
                <div className="mt-1 flex justify-between text-[10px] tabular-nums text-white/45">
                  <span>{formatTime(position)}</span><span>{formatTime(duration)}</span>
                </div>
              </div>

              <div className="mt-5 flex items-center gap-3 md:gap-5">
                <button onClick={() => setShuffle((value) => !value)} className={`rounded-full p-2 ${shuffle ? "text-acid" : "text-white/55 hover:text-white"}`} aria-label="Toggle shuffle">
                  <Icon name="shuffle" size={18} />
                </button>
                <button onClick={prevTrack} className="rounded-full p-2 text-white/75 hover:text-white" aria-label="Previous track">
                  <Icon name="skipBack" size={23} />
                </button>
                <button onClick={togglePlay} className="flex h-14 w-14 items-center justify-center rounded-full bg-white text-black shadow-lg transition hover:scale-105" aria-label={playing ? "Pause" : "Play"}>
                  <Icon name={playing ? "pause" : "play"} size={24} />
                </button>
                <button onClick={() => nextTrack()} className="rounded-full p-2 text-white/75 hover:text-white" aria-label="Next track">
                  <Icon name="skipForward" size={23} />
                </button>
                <button
                  onClick={() => setRepeat((value) => value === "off" ? "all" : value === "all" ? "one" : "off")}
                  className={`rounded-full p-2 ${repeat !== "off" ? "text-acid" : "text-white/55 hover:text-white"}`}
                  aria-label={`Repeat ${repeat}`}
                  title={`Repeat ${repeat}`}
                >
                  <Icon name={repeat === "one" ? "repeatOne" : "repeat"} size={18} />
                </button>
              </div>
              <div className="mt-6 flex w-full max-w-2xl items-center justify-between text-[11px] text-white/40">
                <span>{current.plays} plays in library</span>
                <button onClick={() => setRoomPanel("lyrics")} className="flex items-center gap-2 rounded-full border border-white/10 px-3 py-1.5 hover:text-white">
                  <Icon name="music" size={13} /> Lyrics
                </button>
              </div>
            </section>

            <section className="panel flex h-[70vh] min-h-[360px] max-h-[760px] min-w-0 flex-col overflow-hidden rounded-3xl bg-black/35 backdrop-blur-xl">
              <div className="flex items-center gap-2 border-b border-white/[0.08] p-4">
                <button onClick={() => setRoomPanel("queue")} className={`rounded-full px-4 py-2 text-xs font-bold ${roomPanel === "queue" ? "bg-white text-black" : "text-white/55 hover:text-white"}`}>
                  Queue <span className="ml-1 text-[10px] opacity-60">{nextInQueue.length}</span>
                </button>
                <button onClick={() => setRoomPanel("lyrics")} className={`rounded-full px-4 py-2 text-xs font-bold ${roomPanel === "lyrics" ? "bg-white text-black" : "text-white/55 hover:text-white"}`}>
                  Lyrics
                </button>
              </div>

              {roomPanel === "queue" ? (
                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                  <div className="mb-3 text-[10px] font-bold uppercase tracking-[0.17em] text-white/40">Now playing</div>
                  <div className="flex items-center gap-3 rounded-xl bg-white/[0.06] p-3">
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-white/10">
                      {current.cover ? <img src={current.cover} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center"><Icon name="music" size={15} /></div>}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-acid">{current.title}</p>
                      <p className="truncate text-[11px] text-white/45">{current.artist}</p>
                    </div>
                    {playing && <span className="flex h-4 items-end gap-0.5" aria-label="Playing">{[0, 1, 2].map((bar) => <i key={bar} className="eq-bar" style={{ "--h": `${8 + bar * 4}px`, "--dur": `${0.5 + bar * 0.2}s` } as CSSProperties} />)}</span>}
                  </div>
                  <div className="mb-2 mt-6 text-[10px] font-bold uppercase tracking-[0.17em] text-white/40">Up next</div>
                  {nextInQueue.length === 0 && <p className="py-8 text-center text-xs text-white/35">The queue is clear. Add tracks with Play next.</p>}
                  <div className="space-y-1">
                    {nextInQueue.map(({ track, index }) => (
                      <div key={`${track.id}-${index}`} className="group flex items-center gap-2 rounded-xl px-2 py-2 hover:bg-white/[0.05]">
                        <button onClick={() => void playById(track.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                          <span className="w-5 text-center text-[10px] tabular-nums text-white/30">{index - activeQueueIndex}</span>
                          <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-white/10">
                            {track.cover ? <img src={track.cover} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center"><Icon name="music" size={14} /></div>}
                          </div>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-semibold">{track.title}</span>
                            <span className="block truncate text-[10px] text-white/40">{track.artist}</span>
                          </span>
                        </button>
                        <button onClick={() => playNext(track.id)} title="Move to play next" aria-label={`Play ${track.title} next`} className="rounded p-1.5 text-white/30 hover:text-acid">
                          <Icon name="skipForward" size={13} />
                        </button>
                        <button onClick={() => reorderQueue(index, index - 1)} disabled={index === activeQueueIndex + 1} title="Move up" aria-label={`Move ${track.title} up`} className="rounded p-1 text-white/30 hover:text-white disabled:opacity-15">
                          <span aria-hidden="true">↑</span>
                        </button>
                        <button onClick={() => reorderQueue(index, index + 1)} disabled={index === queueIds.length - 1} title="Move down" aria-label={`Move ${track.title} down`} className="rounded p-1 text-white/30 hover:text-white disabled:opacity-15">
                          <span aria-hidden="true">↓</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div ref={lyricScrollerRef} className="min-h-0 flex-1 overflow-y-auto p-5 md:p-7">
                  <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.17em] text-white/40"><Icon name="music" size={13} /> Lyrics</div>
                  {lyrics
                    ? <div>
                      {syncedLyricLines.length > 0 ? (
                        <div className="mt-5 space-y-1.5">
                          {syncedLyricLines.map((line, index) => (
                            <button
                              key={`${line.time}-${index}`}
                              ref={index === activeLyricIndex ? activeLyricRef : null}
                              type="button"
                              aria-current={index === activeLyricIndex ? "true" : undefined}
                              onClick={() => seek(line.time)}
                              className={`lyric-line block w-full rounded-xl px-3 py-1.5 text-left leading-7 ${
                                index === activeLyricIndex
                                  ? "text-lg font-bold"
                                  : "text-base text-white/45 hover:text-white/80"
                              }`}
                            >
                              {line.text}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-5 whitespace-pre-wrap text-sm leading-7 text-white/80">{lyrics}</p>
                      )}
                      {(!embeddedLyrics || remoteSyncedLyricsActive) && fetchedLyrics?.status === "ready" && (
                        <div className="mt-6 border-t border-white/[0.08] pt-4">
                          <a
                            href="https://lrclib.net/"
                            target="_blank"
                            rel="noreferrer"
                            className="text-[10px] font-semibold text-white/45 hover:text-white"
                          >
                            Lyrics from LRCLIB
                          </a>
                        </div>
                      )}
                    </div>
                    : <div className="flex h-64 flex-col items-center justify-center text-center">
                      <Icon name="music" size={30} className="text-white/20" />
                      <p className="mt-3 text-sm font-semibold text-white/60">
                        {fetchedLyrics?.status === "loading" ? "Looking for lyrics" :
                          fetchedLyrics?.status === "instrumental" ? "Instrumental track" :
                            fetchedLyrics?.status === "not_found" ? "No lyrics found" :
                              fetchedLyrics?.status === "error" ? "Lyrics lookup unavailable" : "Looking for lyrics"}
                      </p>
                      <p className="mt-1 max-w-xs text-xs leading-relaxed text-white/35">
                        {fetchedLyrics?.status === "loading" ? "Checking LRCLIB…" :
                          fetchedLyrics?.status === "instrumental" ? "LRCLIB marks this track as instrumental." :
                            fetchedLyrics?.status === "not_found" ? "No lyrics were found for this track." :
                              fetchedLyrics?.status === "error" ? fetchedLyrics.error : "Checking LRCLIB…"}
                      </p>
                      {fetchedLyrics?.status === "error" && (
                        <button
                          onClick={() => {
                            delete remoteLyricsRef.current[current.id];
                            setRemoteLyrics({ ...remoteLyricsRef.current });
                            lyricsRequests.current.delete(current.id);
                            setLyricsRetryVersion((version) => version + 1);
                          }}
                          className="mt-4 rounded-full border border-white/15 px-3 py-1.5 text-[10px] font-semibold text-white/65 hover:text-white"
                        >
                          Try again
                        </button>
                      )}
                    </div>}
                </div>
              )}
            </section>
          </div>

          <section>
            <div className="mb-4 flex items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">Made from your listening</p>
                <h2 className="mt-1 text-xl font-black tracking-tight">Daily mixes</h2>
              </div>
              <span className="text-[10px] text-white/35">Refreshes daily</span>
            </div>
            {dailyMixes.length ? (
              <div className="grid gap-3 md:grid-cols-3">
                {dailyMixes.map((mix, index) => {
                  const mixTracks = mix.trackIds
                    .slice(0, 4)
                    .map((id) => tracks.find((track) => track.id === id))
                    .filter((track): track is LocalTrack => !!track);
                  const tone = ["#9c82e8", "#cf8e73", "#68aa9f"][index] ?? "#8b5cf6";

                  return (
                    <button key={mix.id} onClick={() => playPlaylist(mix.trackIds)} className="panel group flex items-center gap-3 rounded-2xl p-4 text-left transition hover:border-white/15 hover:bg-white/[0.035]">
                      <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#17151d] shadow-lg transition-transform group-hover:scale-[1.03]">
                        {mixTracks.length === 1 ? (
                          mixTracks[0].cover
                            ? <img src={mixTracks[0].cover} alt="" className="h-full w-full object-cover" />
                            : <div className="grid h-full w-full place-items-center" style={{ background: `linear-gradient(145deg, ${tone}88, #17151d)` }}><Icon name="music" size={19} className="text-white/75" /></div>
                        ) : (
                          <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-px bg-black/30">
                            {Array.from({ length: 4 }, (_, cellIndex) => {
                              const track = mixTracks[cellIndex % Math.max(mixTracks.length, 1)];
                              return (
                                <span key={cellIndex} className="overflow-hidden bg-white/[0.06]">
                                  {track?.cover
                                    ? <img src={track.cover} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-110" />
                                    : <span className="block h-full w-full" style={{ background: `linear-gradient(145deg, ${tone}${cellIndex % 2 ? "44" : "88"}, #17151d)` }} />}
                                </span>
                              );
                            })}
                          </div>
                        )}
                        <span className="absolute bottom-1 right-1 grid h-5 w-5 place-items-center rounded-md border border-white/10 bg-black/55 text-white/85 shadow backdrop-blur-sm">
                          <Icon name={MIX_ICONS[index] ?? "music"} size={11} />
                        </span>
                      </div>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold">{mix.name}</span>
                        <span className="mt-1 block text-[11px] text-white/40">{mix.trackIds.length} tracks · {mix.description}</span>
                      </span>
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/45 opacity-0 transition group-hover:bg-white/10 group-hover:text-white group-hover:opacity-100">
                        <Icon name="play" size={14} />
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="panel rounded-2xl p-5 text-sm text-white/45">Listen to tracks or add favorites to build your first daily mixes.</div>
            )}
          </section>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <section className="panel rounded-2xl p-5">
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">Your listening history</p>
                  <h2 className="mt-1 text-lg font-black">Recently played</h2>
                </div>
                {resumeSnapshot && <button onClick={resumeLastTrack} className="text-[11px] font-bold text-acid hover:text-white">Resume last session</button>}
              </div>
              {recentTracks.length === 0 ? (
                <p className="py-8 text-center text-xs text-white/35">Your played tracks will show up here.</p>
              ) : (
                <div className="mt-4 space-y-1">
                  {recentTracks.slice(0, 6).map((track) => (
                    <button key={track.id} onClick={() => selectTrack(track.id)} className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-white/[0.05]">
                      <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-white/10">
                        {track.cover ? <img src={track.cover} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center"><Icon name="music" size={14} /></div>}
                      </div>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold">{track.title}</span>
                        <span className="block truncate text-[10px] text-white/40">{track.artist}</span>
                      </span>
                      <Icon name="play" size={13} className="text-white/35" />
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="panel rounded-2xl p-5">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">Your all-time muZic</p>
                  <h2 className="mt-1 text-lg font-black">Wrapped</h2>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-black text-acid">{Math.round(listeningSummary.totalSeconds / 60)}</div>
                  <div className="text-[10px] text-white/40">minutes listened</div>
                </div>
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-white/35">Top artists</p>
                  {listeningSummary.topArtists.length ? listeningSummary.topArtists.slice(0, 3).map((artist, index) => (
                    <div key={artist.name} className="flex items-center gap-2 py-1.5">
                      <span className="w-4 text-[10px] text-white/30">{index + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold">{artist.name}</span>
                      <span className="text-[10px] text-white/35">{Math.round(artist.seconds / 60)}m</span>
                    </div>
                  )) : <p className="text-xs text-white/35">Keep listening to build your recap.</p>}
                </div>
                <div>
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-white/35">Top tracks</p>
                  {listeningSummary.topTracks.length ? listeningSummary.topTracks.slice(0, 3).map((track, index) => (
                    <button key={track.id} onClick={() => selectTrack(track.id)} className="flex w-full items-center gap-2 py-1.5 text-left">
                      <span className="w-4 text-[10px] text-white/30">{index + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold hover:text-acid">{track.title}</span>
                      <span className="text-[10px] text-white/35">{Math.round(track.seconds / 60)}m</span>
                    </button>
                  )) : <p className="text-xs text-white/35">Your top tracks will show here.</p>}
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    );
  }
  /* eslint-enable @next/next/no-img-element */

  function renderView() {
    if (expanded) return renderListeningRoom();
    if (view === "playlists") {
      if (playlistDetail) return renderPlaylistDetail();
      return renderPlaylists();
    }
    if (view === "library") return renderLibrary();
    if (view === "import") return renderImport();
    if (view === "downloads") return renderDownloads();
    if (view === "settings") return renderSettings();
    if (view === "favorites") {
      const content = (
        <div className="rise space-y-6">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">Your collection</p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight">Favorites</h2>
          </div>
          {renderTrackTable(favorites, "No favorites yet - tap the heart on any track.")}
        </div>
      );
      return content;
    }
    return renderLibrary();
  }

  const createPlaylistModal = showCreatePlaylist && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={() => setShowCreatePlaylist(false)}>
      <div className="panel w-full max-w-md mx-4 rounded-2xl p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold">Create playlist</h3>
          <button onClick={() => setShowCreatePlaylist(false)} className="rounded-lg p-1.5 text-white/25 hover:text-white">
            <Icon name="x" size={18} />
          </button>
        </div>
        <input
          value={createPlaylistName}
          onChange={(e) => setCreatePlaylistName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && createPlaylist(createPlaylistName)}
          placeholder="Playlist name"
          autoFocus
          className="h-11 w-full rounded-xl border border-white/10 bg-black/30 px-4 text-sm outline-none placeholder:text-white/25 focus:border-acid/50"
        />
        <div className="mt-4 flex justify-end gap-2">
          <button onClick={() => setShowCreatePlaylist(false)} className="btn-ghost flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-[11px] font-semibold text-white/75">
            <Icon name="x" size={12} /> Cancel
          </button>
          <button
            onClick={() => createPlaylist(createPlaylistName)}
            disabled={!createPlaylistName.trim()}
            className="btn-primary flex items-center gap-2 rounded-full px-4 py-2 text-[11px] font-bold disabled:opacity-40"
          >
            <Icon name="plus" size={12} /> Create
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-ink text-white">
      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={onTimeUpdate}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
          if (pendingSeek.current > 0 && Number.isFinite(d)) {
            const startAt = Math.min(pendingSeek.current, Math.max(0, d - 1));
            e.currentTarget.currentTime = startAt;
            setPosition(startAt);
            pendingSeek.current = 0;
          }
        }}
        onPlay={onPlaybackStart}
        onPause={onPlaybackPause}
        onEnded={onEnded}
        onError={() => {
          if (!audioRef.current?.src) return;
          setPlaying(false);
          notify("This file can't be played — it may be missing or corrupted");
          void refreshLibrary();
        }}
      />

      <div className="flex min-h-0 flex-1">
        {!expanded && <aside className="hidden lg:flex w-[220px] shrink-0 flex-col border-r border-white/[0.07] bg-[#0b0d12] px-3 pb-3 pt-5">
          <div className="flex items-center gap-2.5 px-3">
            <img src="/logo.png" alt="muZic" className="h-auto w-full object-contain" />
          </div>

          <nav className="mt-8 space-y-1">
            {NAV.map((item) => (
              <button key={item.id} onClick={() => setView(item.id)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition ${view === item.id ? "bg-white/[0.08] text-white" : "text-white/45 hover:bg-white/[0.04] hover:text-white/80"}`}>
                <Icon name={item.icon} size={17} className={view === item.id ? "text-acid" : ""} />
                <span className="flex-1 text-left">{item.label}</span>
                {item.id === "favorites" && <span className="text-[10px] text-white/25">{favorites.length}</span>}
                {item.id === "playlists" && <span className="text-[10px] text-white/25">{playlists.length}</span>}
              </button>
            ))}
          </nav>

          <div className="mt-auto">
            <div className="rounded-xl border border-white/[0.07] bg-[#0e1117] p-3">
              <div className="mb-2 text-[9px] font-bold uppercase tracking-[0.14em] text-white/35">Storage</div>
              <div className="text-[11px] text-white/50 font-mono">This device</div>
              <div className="mt-1 text-[10px] text-white/35">{formatBytes(stats.totalSize)} · {stats.libraryCount} tracks</div>
            </div>
          </div>
        </aside>}

        <main className="flex-1 overflow-y-auto px-4 py-6 md:px-8 md:py-8">
          {!expanded && <div className="mb-5 flex items-center gap-2 lg:hidden">
            <img src="/logo.png" alt="muZic" className="h-16 w-auto max-w-[220px] object-contain" />
          </div>}
          {renderView()}
        </main>
      </div>

      {!expanded && <nav className="flex shrink-0 items-stretch justify-around border-t border-white/[0.07] bg-[#0b0d12] px-1 pb-[env(safe-area-inset-bottom)] lg:hidden">
        {NAV.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setView(item.id)}
            className={`flex flex-1 flex-col items-center gap-1 py-2.5 text-[9px] font-semibold uppercase tracking-[0.12em] transition ${view === item.id ? "text-acid" : "text-white/40"}`}
          >
            <Icon name={item.icon} size={19} />
            <span>{item.label}</span>
          </button>
        ))}
      </nav>}

      <div className="shrink-0 border-t border-white/[0.08] bg-[#0b0d12] px-4 py-3">
        <div className="flex items-center gap-4">
          <button type="button" onClick={() => setExpanded(true)} className="hidden min-w-0 w-48 items-center gap-3 text-left sm:flex" aria-label="Expand player">
            <div className="h-12 w-12 shrink-0 rounded-lg bg-gradient-to-br from-white/10 to-white/5 flex items-center justify-center text-acid">
              {current?.cover ? (
                <img src={current.cover} alt="" className="h-12 w-12 rounded-lg object-cover" />
              ) : (
                <Icon name="music" size={18} />
              )}
            </div>
            <div className="min-w-0">
              <div className="truncate text-[13px] font-semibold">{current?.title ?? "No track"}</div>
              <div className="truncate text-[11px] text-white/40">{current?.artist ?? "—"}</div>
            </div>
          </button>
          <button type="button" onClick={() => setExpanded(true)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/55 hover:bg-white/10 hover:text-white sm:hidden" aria-label="Expand player">
            <Icon name="arrowUpRight" size={17} />
          </button>

          <div className="flex flex-1 flex-col items-center gap-1">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setShuffle((s) => !s)}
                className={`rounded-lg p-2 transition ${shuffle ? "text-acid" : "text-white/45 hover:text-white"}`}
                aria-label="Shuffle"
                title="Shuffle"
              >
                <Icon name="shuffle" size={16} />
              </button>

              <button onClick={prevTrack} className="rounded-lg p-2 text-white/45 hover:text-white" aria-label="Previous">
                <Icon name="skipBack" size={18} />
              </button>
              <button onClick={togglePlay} className="flex h-10 w-10 items-center justify-center rounded-full bg-acid text-white" aria-label="Play">
                <Icon name={playing ? "pause" : "play"} size={18} />
              </button>
              <button onClick={() => nextTrack()} className="rounded-lg p-2 text-white/45 hover:text-white" aria-label="Next">
                <Icon name="skipForward" size={18} />
              </button>

              <button
                onClick={() => setRepeat((r) => (r === "off" ? "all" : r === "all" ? "one" : "off"))}
                className={`rounded-lg p-2 transition ${repeat !== "off" ? "text-acid" : "text-white/45 hover:text-white"}`}
                aria-label="Repeat"
                title={`Repeat: ${repeat}`}
              >
                {repeat === "one" ? <Icon name="repeatOne" size={16} /> : <Icon name="repeat" size={16} />}
              </button>
            </div>
            <div className="flex w-full max-w-xl items-center gap-2">
              <span className="w-10 text-right text-[11px] tabular-nums text-white/40">{formatTime(position)}</span>
              <input
                type="range"
                className="progress-range flex-1"
                min={0}
                max={duration || 1}
                step={0.1}
                value={position}
                onChange={(e) => seek(Number(e.target.value))}
                aria-label="Seek"
              />
              <span className="w-10 text-[11px] tabular-nums text-white/40">{formatTime(duration)}</span>
            </div>
          </div>

          <div className="hidden w-48 items-center gap-2 md:flex">
            <button onClick={() => setMuted((m) => !m)} className="text-white/45 hover:text-white">
              <Icon name={muted ? "volumeX" : "volume"} size={18} />
            </button>
            <input
              type="range"
              className="progress-range w-24"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              onChange={(e) => setVolumePersist(Number(e.target.value))}
              aria-label="Volume"
            />
          </div>
        </div>
      </div>

      {toast && (
        <div role="status" aria-live="polite" className="fixed bottom-40 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-white/10 bg-[#171a22] px-4 py-2 text-sm text-white shadow-xl lg:bottom-24">
          {toast}
        </div>
      )}

      {createPlaylistModal}
    </div>
  );
}