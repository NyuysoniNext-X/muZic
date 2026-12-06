import fs from "node:fs/promises";
import path from "node:path";

const IMPORT_SIDECAR_SUFFIXES = [".info.json", ".description", ".annotations.xml"];
const AUDIO_EXTENSIONS = new Set([".m4a", ".mp3", ".webm", ".opus", ".ogg", ".aac", ".wav", ".flac", ".mp4"]);

export function selectImportedMediaFile(files) {
  return files.find((file) => AUDIO_EXTENSIONS.has(path.extname(file).toLowerCase())) ?? null;
}

export async function readImportTextMetadata(directory, audioFile, metadata) {
  const stem = path.basename(audioFile, path.extname(audioFile));
  const result = { ...metadata };
  const descriptionPath = path.join(directory, `${stem}.description`);
  try {
    if (typeof result.description !== "string") {
      result.description = await fs.readFile(descriptionPath, "utf8");
    }
  } catch { /* description is optional */ }

  const annotationsPath = path.join(directory, `${stem}.annotations.xml`);
  try {
    result.annotationsXml = await fs.readFile(annotationsPath, "utf8");
  } catch { /* annotations are optional */ }

  return result;
}

export async function copyImportSidecars(sourceDir, destinationDir, sourceMediaFile, destinationMediaFile) {
  const sourceStem = path.basename(sourceMediaFile, path.extname(sourceMediaFile));
  const destinationStem = path.basename(destinationMediaFile, path.extname(destinationMediaFile));
  const sourceFiles = new Set(await fs.readdir(sourceDir));
  const copied = [];

  for (const suffix of IMPORT_SIDECAR_SUFFIXES) {
    const sourceName = `${sourceStem}${suffix}`;
    if (!sourceFiles.has(sourceName)) continue;
    const destinationName = `${destinationStem}${suffix}`;
    await fs.copyFile(
      path.join(/*turbopackIgnore: true*/ sourceDir, sourceName),
      path.join(/*turbopackIgnore: true*/ destinationDir, destinationName),
    );
    copied.push(destinationName);
  }

  return copied;
}
