import assert from "node:assert/strict";
import test from "node:test";
import { isPlaylistUrl, normalizePlaylistPayload } from "../src/lib/playlistModel.mjs";

test("recognizes playlist URLs without treating a single video as a playlist", () => {
  assert.equal(isPlaylistUrl("https://www.youtube.com/watch?v=abc123&list=PLxyz"), true);
  assert.equal(isPlaylistUrl("https://soundcloud.com/artist/sets/collection"), true);
  assert.equal(isPlaylistUrl("https://www.youtube.com/watch?v=abc123"), false);
});

test("normalizes flat yt-dlp playlist entries without losing order", () => {
  const playlist = normalizePlaylistPayload({
    id: "PLxyz",
    title: "Road Mix",
    entries: [
      { id: "first01", title: "First", duration: 12 },
      null,
      { id: "second2", title: "Second", url: "https://soundcloud.com/a/b" },
    ],
  }, "https://www.youtube.com/playlist?list=PLxyz");

  assert.equal(playlist.name, "Road Mix");
  assert.deepEqual(playlist.entries.map((entry) => entry.title), ["First", "Second"]);
  assert.deepEqual(playlist.entries.map((entry) => entry.url), [
    "https://www.youtube.com/watch?v=first01",
    "https://soundcloud.com/a/b",
  ]);
});
