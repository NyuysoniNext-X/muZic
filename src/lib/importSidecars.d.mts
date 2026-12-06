export function selectImportedMediaFile(files: string[]): string | null;

export function readImportTextMetadata(
  directory: string,
  audioFile: string,
  metadata: Record<string, unknown>,
): Promise<Record<string, unknown>>;

export function copyImportSidecars(
  sourceDir: string,
  destinationDir: string,
  sourceMediaFile: string,
  destinationMediaFile: string,
): Promise<string[]>;
