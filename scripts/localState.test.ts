import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { readLocalState, updateLocalState } from "../src/lib/localState";

test("persists playlists, settings, and listening events in a local JSON file", async () => {
  const directory = await mkdtemp(path.join(process.env.TMPDIR ?? os.tmpdir(), "muzic-state-test-"));
  try {
    const playlist = { id: "mix-1", name: "Night drive", trackIds: ["a", "b"], createdAt: "2026-12-03T00:00:00.000Z" };
    await updateLocalState(directory, (state) => ({
      ...state,
      playlists: [playlist],
      settings: { ...state.settings, autoplay: "false" },
      events: [{ id: "event-1", trackId: "a", playedAt: "2026-12-03T00:00:00.000Z", seconds: 42 }],
    }));

    assert.deepEqual(await readLocalState(directory), {
      playlists: [playlist],
      settings: { autoplay: "false", gapless: "true" },
      events: [{ id: "event-1", trackId: "a", playedAt: "2026-12-03T00:00:00.000Z", seconds: 42 }],
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
