import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const DATA_FILE = ".muzic-data.json";
let writeQueue = Promise.resolve();

export type LocalState = {
  playlists: Array<Record<string, unknown>>;
  settings: Record<string, string>;
  events: Array<Record<string, unknown>>;
};

function emptyState(): LocalState {
  return { playlists: [], settings: { autoplay: "true", gapless: "true" }, events: [] };
}

function normalizeState(value: unknown): LocalState {
  const state = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    playlists: Array.isArray(state.playlists) ? state.playlists : [],
    settings: {
      ...emptyState().settings,
      ...(state.settings && typeof state.settings === "object" ? (state.settings as Record<string, string>) : {}),
    },
    events: Array.isArray(state.events) ? state.events : [],
  };
}

export async function readLocalState(directory: string): Promise<LocalState> {
  try {
    const data = await fs.readFile(path.join(directory, DATA_FILE), "utf8");
    return normalizeState(JSON.parse(data));
  } catch {
    return emptyState();
  }
}

export async function updateLocalState(
  directory: string,
  updater: (state: LocalState) => LocalState | Promise<LocalState>,
): Promise<LocalState> {
  const operation = writeQueue.then(async () => {
    const current = await readLocalState(directory);
    const next = normalizeState(await updater(current));
    await fs.mkdir(directory, { recursive: true });
    const destination = path.join(directory, DATA_FILE);
    const temporary = `${destination}.${process.pid}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(temporary, JSON.stringify(next, null, 2), "utf8");
      await fs.rename(temporary, destination);
      return next;
    } finally {
      await fs.rm(temporary, { force: true }).catch(() => {});
    }
  });
  writeQueue = operation.then(() => undefined, () => undefined);
  return operation;
}
