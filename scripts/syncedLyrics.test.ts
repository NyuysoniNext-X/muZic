import assert from "node:assert/strict";
import { test } from "node:test";
import { getActiveLyricIndex, parseSyncedLyrics } from "../src/lib/syncedLyrics";

test("parses LRC timestamps and multiple timestamps on one line", () => {
  const lines = parseSyncedLyrics(
    "[ar:Example Artist]\n[00:01.20]First line\n[00:03.5][00:04.25]Repeated line",
  );
  assert.deepEqual(lines, [
    { time: 1.2, text: "First line" },
    { time: 3.5, text: "Repeated line" },
    { time: 4.25, text: "Repeated line" },
  ]);
});

test("finds the lyric active at playback position", () => {
  const lines = parseSyncedLyrics("[00:01.00]First\n[00:03.00]Second\n[00:06.00]Third");
  assert.equal(getActiveLyricIndex(lines, 0), -1);
  assert.equal(getActiveLyricIndex(lines, 2.9), 0);
  assert.equal(getActiveLyricIndex(lines, 3), 1);
  assert.equal(getActiveLyricIndex(lines, 8), 2);
});
