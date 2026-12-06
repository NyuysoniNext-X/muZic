function firstString(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return "";
}

function safeUrl(value) {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

export function isPlaylistUrl(value) {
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

export function normalizePlaylistPayload(payload, sourceUrl) {
  const root = payload && typeof payload === "object" ? payload : {};
  const rawEntries = Array.isArray(root.entries)
    ? root.entries
    : Array.isArray(root.tracks)
      ? root.tracks
      : [];
  const youtubeSource = /(^|\.)youtube\.com$|(^|\.)youtu\.be$/i.test(new URL(sourceUrl).hostname);
  const entries = rawEntries.flatMap((raw, index) => {
    if (!raw || typeof raw !== "object") return [];
    const entry = raw;
    const id = firstString(entry.id, entry.video_id, entry.videoId, entry.url) || `entry-${index + 1}`;
    const rawUrl = safeUrl(firstString(entry.webpage_url, entry.original_url, entry.url, entry.link));
    const url = rawUrl || (youtubeSource && entry.id
      ? `https://www.youtube.com/watch?v=${encodeURIComponent(String(entry.id))}`
      : "");
    if (!url) return [];
    const thumbnails = Array.isArray(entry.thumbnails) ? entry.thumbnails : [];
    const thumbnail = firstString(entry.thumbnail, entry.thumbnail_url) ||
      firstString(...thumbnails.map((item) => item?.url));
    return [{
      id: String(entry.id ?? id),
      title: firstString(entry.title, entry.name) || `Track ${index + 1}`,
      artist: firstString(entry.artist, entry.uploader, entry.channel, entry.creator) || "Unknown artist",
      duration: Math.max(0, Math.round(Number(entry.duration ?? entry.duration_seconds) || 0)),
      thumbnail,
      url,
      position: index,
    }];
  });
  let playlistId = firstString(root.id, root.playlist_id, root.playlistId);
  try {
    playlistId ||= new URL(sourceUrl).searchParams.get("list") ?? "";
  } catch { /* source URL validated by caller */ }
  return {
    id: playlistId || `playlist-${Date.now()}`,
    name: firstString(root.title, root.playlist_title, root.name) || "Imported playlist",
    description: firstString(root.description),
    cover: firstString(root.thumbnail, root.thumbnail_url),
    sourceUrl,
    entries,
  };
}
