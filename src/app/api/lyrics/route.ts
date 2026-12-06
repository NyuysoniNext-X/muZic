export const dynamic = "force-dynamic";

const API_BASE = "https://lrclib.net/api/get";
const MIN_REQUEST_INTERVAL_MS = 700;

type LyricsRecord = {
  trackName?: unknown;
  artistName?: unknown;
  duration?: unknown;
  plainLyrics?: unknown;
  syncedLyrics?: unknown;
  instrumental?: unknown;
};

let requestQueue: Promise<void> = Promise.resolve();
let nextRequestAt = 0;
let retryAfterAt = 0;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function jsonResponse(body: Record<string, unknown>, status = 200, headers?: HeadersInit) {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Cache-Control", "private, no-store");
  return Response.json(body, { status, headers: responseHeaders });
}

function parseRetryAfter(value: string | null): number {
  if (!value) return 1;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds > 0) return Math.ceil(seconds);
  const date = Date.parse(value);
  return Number.isNaN(date) ? 1 : Math.max(1, Math.ceil((date - Date.now()) / 1000));
}

function normalizeText(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function normalizeTrackTitle(value: string, artist: string): string {
  let title = value.normalize("NFKC");
  const artistPrefix = title.match(/^(.+?)\s+[-–—:|]\s+(.+)$/u);
  if (artistPrefix && normalizeText(artistPrefix[1]) === normalizeText(artist)) {
    title = artistPrefix[2];
  }
  title = title.replace(/\s*[\[(]?(?:official\s+)?(?:music\s+)?(?:video|visualizer|lyrics?|audio)(?:\s+only)?[\])]?\s*$/iu, "");
  return normalizeText(title);
}

function matchesSearchResult(
  record: Record<string, unknown>,
  title: string,
  artist: string,
  duration: number,
): boolean {
  if (typeof record.trackName !== "string" || typeof record.artistName !== "string") return false;
  if (normalizeText(record.artistName) !== normalizeText(artist)) return false;
  if (normalizeTrackTitle(record.trackName, artist) !== normalizeTrackTitle(title, artist)) return false;
  if (duration > 0) {
    if (typeof record.duration !== "number" || Math.abs(record.duration - duration) > 2) return false;
  }
  return true;
}

function makeLyricsResponse(record: LyricsRecord): Response {
  if (record.instrumental === true) return jsonResponse({ status: "instrumental" });

  const plainLyrics = typeof record.plainLyrics === "string" ? record.plainLyrics.trim() : "";
  const syncedLyrics = typeof record.syncedLyrics === "string" ? record.syncedLyrics.trim() : "";
  const lyrics = plainLyrics || syncedLyrics;
  if (!lyrics) return jsonResponse({ status: "not_found" });
  return jsonResponse({ status: "ready", lyrics, syncedLyrics: syncedLyrics || undefined });
}

function upstreamErrorResponse(response: Response): Response {
  if (response.status === 429 || response.status === 503) {
    const retryAfterSeconds = parseRetryAfter(response.headers.get("Retry-After"));
    return jsonResponse(
      {
        error: response.status === 429
          ? "LRCLIB rate-limited this lookup. Please wait before trying again."
          : "LRCLIB is temporarily unavailable. Please try again later.",
        retryAfterSeconds,
      },
      response.status,
      { "Retry-After": String(retryAfterSeconds) },
    );
  }
  return jsonResponse({ error: `LRCLIB returned HTTP ${response.status}.` }, 502);
}

async function fetchLyrics(url: URL): Promise<Response> {
  let releaseQueue = () => {};
  const previousRequest = requestQueue;
  requestQueue = new Promise<void>((resolve) => {
    releaseQueue = resolve;
  });
  await previousRequest;

  try {
    const waitUntil = Math.max(nextRequestAt, retryAfterAt);
    const waitMs = waitUntil - Date.now();
    if (waitMs > 0) await new Promise<void>((resolve) => setTimeout(resolve, waitMs));

    nextRequestAt = Date.now() + MIN_REQUEST_INTERVAL_MS;
    const response = await fetch(url, {
      headers: { "User-Agent": "muZic/1.0.0 (local-first music player)" },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    if (response.status === 429 || response.status === 503) {
      retryAfterAt = Math.max(
        retryAfterAt,
        Date.now() + parseRetryAfter(response.headers.get("Retry-After")) * 1000,
      );
    }
    return response;
  } finally {
    releaseQueue();
  }
}

export async function POST(request: Request) {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return jsonResponse({ error: "Request body must be valid JSON." }, 400);
  }

  if (!isRecord(input)) {
    return jsonResponse({ error: "Request body must contain a title and artist." }, 400);
  }

  const title = typeof input.title === "string" ? input.title.trim() : "";
  const artist = typeof input.artist === "string" ? input.artist.trim() : "";
  const album = typeof input.album === "string" ? input.album.trim() : "";
  const duration = typeof input.duration === "number" && Number.isFinite(input.duration)
    ? Math.round(input.duration)
    : 0;

  if (!title || !artist || title.length > 200 || artist.length > 200 || album.length > 200) {
    return jsonResponse({ error: "Track title, artist, or album is invalid." }, 400);
  }

  const params = new URLSearchParams({ track_name: title, artist_name: artist });
  if (album) params.set("album_name", album);
  if (duration >= 1 && duration <= 3600) params.set("duration", String(duration));
  const url = new URL(API_BASE);
  url.search = params.toString();

  try {
    const response = await fetchLyrics(url);
    if (response.status === 429 || response.status === 503) {
      return upstreamErrorResponse(response);
    }

    if (response.status !== 404) {
      if (!response.ok) return upstreamErrorResponse(response);
      if (!response.headers.get("Content-Type")?.includes("application/json")) {
        return jsonResponse({ error: "LRCLIB returned an unexpected response." }, 502);
      }
      const payload: unknown = await response.json();
      if (!isRecord(payload)) {
        return jsonResponse({ error: "LRCLIB returned an unexpected response." }, 502);
      }
      return makeLyricsResponse(payload as LyricsRecord);
    }

    const searchUrl = new URL("https://lrclib.net/api/search");
    searchUrl.searchParams.set("q", title);
    const searchResponse = await fetchLyrics(searchUrl);
    if (searchResponse.status === 404) return jsonResponse({ status: "not_found" });
    if (!searchResponse.ok) return upstreamErrorResponse(searchResponse);
    if (!searchResponse.headers.get("Content-Type")?.includes("application/json")) {
      return jsonResponse({ error: "LRCLIB returned an unexpected response." }, 502);
    }

    const searchResults: unknown = await searchResponse.json();
    if (!Array.isArray(searchResults)) {
      return jsonResponse({ error: "LRCLIB returned an unexpected search response." }, 502);
    }
    const candidates = searchResults.filter(
      (candidate): candidate is Record<string, unknown> =>
        isRecord(candidate) && matchesSearchResult(candidate, title, artist, duration),
    );
    const match = candidates.find((candidate) =>
      (typeof candidate.plainLyrics === "string" && candidate.plainLyrics.trim()) ||
      (typeof candidate.syncedLyrics === "string" && candidate.syncedLyrics.trim()) ||
      candidate.instrumental === true,
    );
    if (!match) return jsonResponse({ status: "not_found" });

    return makeLyricsResponse(match as LyricsRecord);
  } catch {
    return jsonResponse({
      error: "Could not contact LRCLIB. Check the connection and try again.",
    }, 502);
  }
}
