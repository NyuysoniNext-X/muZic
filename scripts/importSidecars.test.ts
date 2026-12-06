import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { copyImportSidecars, readImportTextMetadata, selectImportedMediaFile } from "../src/lib/importSidecars.mjs";

test("selects the audio file even when yt-dlp sidecars come first", () => {
  assert.equal(
    selectImportedMediaFile(["abc123.description", "abc123.info.json", "abc123.m4a", "abc123.annotations.xml"]),
    "abc123.m4a",
  );
});

test("copies yt-dlp metadata and description beside the persisted audio file", async () => {
  const root = await mkdtemp(path.join(process.env.TMPDIR ?? os.tmpdir(), "muzic-import-test-"));
  const sourceDir = path.join(root, "temporary");
  const musicDir = path.join(root, "music");
  await mkdir(sourceDir);
  await mkdir(musicDir);

  try {
    const metadata = JSON.stringify({ id: "abc123", title: "Local metadata", uploader: "Artist" });
    await writeFile(path.join(sourceDir, "abc123.info.json"), metadata);
    await writeFile(path.join(sourceDir, "abc123.description"), "description text");
    await writeFile(path.join(sourceDir, "abc123.annotations.xml"), "<annotations />");
    await writeFile(path.join(sourceDir, "abc123.m4a"), "audio fixture");

    const copied = await copyImportSidecars(sourceDir, musicDir, "abc123.m4a", "yt-abc123.m4a");

    assert.deepEqual(copied.sort(), ["yt-abc123.annotations.xml", "yt-abc123.description", "yt-abc123.info.json"]);
    assert.equal(await readFile(path.join(musicDir, "yt-abc123.info.json"), "utf8"), metadata);
    assert.equal(await readFile(path.join(musicDir, "yt-abc123.description"), "utf8"), "description text");
    assert.deepEqual(await readImportTextMetadata(musicDir, "yt-abc123.m4a", {}), {
      description: "description text",
      annotationsXml: "<annotations />",
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
