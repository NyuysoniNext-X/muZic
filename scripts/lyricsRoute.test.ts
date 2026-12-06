import assert from "node:assert/strict";
import { test } from "node:test";
import { POST } from "../src/app/api/lyrics/route";

const trackRequest = (overrides: Record<string, unknown> = {}) => new Request("http://localhost/api/lyrics", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    title: "Test Track",
    artist: "Test Artist",
    album: "Test Album",
    duration: 222.4,
    ...overrides,
  }),
});

test("lyrics endpoint uses LRCLIB's track signature and returns lyrics without caching", async () => {
  const originalFetch = globalThis.fetch;
  let requestUrl: URL | undefined;
  let userAgent: string | null = null;
  globalThis.fetch = async (input, init) => {
    requestUrl = new URL(String(input));
    userAgent = new Headers(init?.headers).get("User-Agent");
    return Response.json({
      id: 123,
      plainLyrics: "Plain lyric text",
      syncedLyrics: "[00:00.00]Synced lyric text",
      instrumental: false,
    });
  };

  try {
    const response = await POST(trackRequest());
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    assert.deepEqual(await response.json(), {
      status: "ready",
      lyrics: "Plain lyric text",
      syncedLyrics: "[00:00.00]Synced lyric text",
    });
    assert.equal(requestUrl?.origin, "https://lrclib.net");
    assert.equal(requestUrl?.pathname, "/api/get");
    assert.equal(requestUrl?.searchParams.get("track_name"), "Test Track");
    assert.equal(requestUrl?.searchParams.get("artist_name"), "Test Artist");
    assert.equal(requestUrl?.searchParams.get("album_name"), "Test Album");
    assert.equal(requestUrl?.searchParams.get("duration"), "222");
    assert.match(userAgent ?? "", /muZic/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("lyrics endpoint finds metadata variants through a validated search fallback", async () => {
  const originalFetch = globalThis.fetch;
  const requests: URL[] = [];
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    requests.push(url);
    if (url.pathname === "/api/get") return new Response(null, { status: 404 });
    return Response.json([
      {
        trackName: "Aanu Ni",
        artistName: "BisiManuel",
        duration: 223,
        plainLyrics: "Correct artist and duration",
      },
      {
        trackName: "Aanu Ni",
        artistName: "Another Artist",
        duration: 222,
        plainLyrics: "Wrong artist",
      },
      {
        trackName: "Aanu Ni",
        artistName: "BisiManuel",
        duration: 240,
        plainLyrics: "Wrong duration",
      },
    ]);
  };

  try {
    const response = await POST(trackRequest({
      title: "Bisimanuel - Aanu Ni (Visualizer)",
      artist: "Bisi Manuel",
      duration: 222,
    }));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      status: "ready",
      lyrics: "Correct artist and duration",
    });
    assert.equal(requests.length, 2);
    assert.equal(requests[0].pathname, "/api/get");
    assert.equal(requests[1].pathname, "/api/search");
    assert.equal(requests[1].searchParams.get("q"), "Bisimanuel - Aanu Ni (Visualizer)");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("lyrics endpoint handles missing records and instrumental tracks", async () => {
  const originalFetch = globalThis.fetch;
  let requestIndex = 0;
  globalThis.fetch = async (input) => {
    const path = new URL(String(input)).pathname;
    requestIndex += 1;
    if (path === "/api/search") return Response.json([]);
    if (requestIndex === 3) {
      return Response.json({ plainLyrics: null, syncedLyrics: null, instrumental: true });
    }
    return new Response(null, { status: 404 });
  };

  try {
    const missing = await POST(trackRequest());
    assert.deepEqual(await missing.json(), { status: "not_found" });
    const instrumental = await POST(trackRequest());
    assert.deepEqual(await instrumental.json(), { status: "instrumental" });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("lyrics endpoint forwards and remembers LRCLIB retry-after limits", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json(
    { message: "Too many requests" },
    { status: 429, headers: { "Retry-After": "3" } },
  );

  try {
    const response = await POST(trackRequest());
    assert.equal(response.status, 429);
    assert.equal(response.headers.get("Retry-After"), "3");
    assert.deepEqual(await response.json(), {
      error: "LRCLIB rate-limited this lookup. Please wait before trying again.",
      retryAfterSeconds: 3,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
