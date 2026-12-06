import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDailyMixes,
  getListeningSummary,
  insertQueueItemNext,
  moveQueueItem,
} from "../src/lib/listeningModel.mjs";

const tracks = [
  { id: "a", title: "First", artist: "Artist A" },
  { id: "b", title: "Second", artist: "Artist B" },
  { id: "c", title: "Third", artist: "Artist A" },
];

test("summarizes listening time and ranks artists and tracks", () => {
  const result = getListeningSummary([
    { trackId: "a", playedAt: "2026-01-01", listenedSeconds: 30 },
    { trackId: "c", playedAt: "2026-01-02", listenedSeconds: 50 },
    { trackId: "missing", playedAt: "2026-01-03", listenedSeconds: 10 },
  ], tracks);

  assert.equal(result.totalSeconds, 90);
  assert.equal(result.topArtists[0].name, "Artist A");
  assert.deepEqual(result.recentIds, ["a", "c"]);
});

test("daily mixes rotate by date and repeat deterministically within the date", () => {
  const history = [{ trackId: "a", playedAt: "2026-01-01", listenedSeconds: 30 }];
  const first = buildDailyMixes(tracks, ["b", "c"], history, "2026-01-01");
  assert.deepEqual(buildDailyMixes(tracks, ["b", "c"], history, "2026-01-01"), first);
  assert.notDeepEqual(buildDailyMixes(tracks, ["b", "c"], history, "2026-01-02"), first);
  assert.ok(first.every((mix) => mix.trackIds.length > 0));
});

test("queue actions insert next and reorder without losing tracks", () => {
  assert.deepEqual(insertQueueItemNext(["a", "b", "c"], "a", "c"), ["a", "c", "b"]);
  assert.deepEqual(moveQueueItem(["a", "b", "c"], 2, 1), ["a", "c", "b"]);
  assert.deepEqual(moveQueueItem(["a"], 0, 2), ["a"]);
});
