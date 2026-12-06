// Client-side track storage backed by IndexedDB.
// Audio blobs and metadata live in the browser's device storage so
// downloads persist on the device (including mobile) without a server disk.

export type StoredTrack = {
  id: string;
  fileName: string;
  mime: string;
  blob: Blob;
  title: string;
  artist: string;
  album: string;
  genre: string;
  duration: number;
  cover: string;
  tone: string;
  sourceUrl: string;
  size: number;
  metadata?: Record<string, unknown>;
  createdAt: string;
  favorite: boolean;
  plays: number;
};

const DB_NAME = "muzic-device";
const STORE = "tracks";
const VERSION = 1;

export function deviceStorageAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

export async function requestDeviceStoragePersistence(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) return false;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB unavailable"));
  });
}

function run<T>(store: IDBObjectStore, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = fn(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Storage request failed"));
  });
}

async function withStore<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => Promise<T>): Promise<T> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, mode);
    const result = await fn(tx.objectStore(STORE));
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Storage transaction failed"));
      tx.onabort = () => reject(tx.error ?? new Error("Storage transaction aborted"));
    });
    return result;
  } finally {
    db.close();
  }
}

export async function listStoredTracks(): Promise<StoredTrack[]> {
  if (!deviceStorageAvailable()) return [];
  return withStore("readonly", (store) =>
    run<StoredTrack[]>(store, "readonly", (s) => s.getAll() as IDBRequest<StoredTrack[]>),
  );
}

export async function getStoredTrack(id: string): Promise<StoredTrack | undefined> {
  if (!deviceStorageAvailable()) return undefined;
  return withStore("readonly", (store) =>
    run<StoredTrack | undefined>(store, "readonly", (s) => s.get(id) as IDBRequest<StoredTrack | undefined>),
  );
}

export async function saveStoredTrack(track: StoredTrack): Promise<void> {
  if (!deviceStorageAvailable()) return;
  await withStore("readwrite", (store) =>
    run<IDBValidKey>(store, "readwrite", (s) => s.put(track)),
  );
}

export async function deleteStoredTrack(id: string): Promise<void> {
  if (!deviceStorageAvailable()) return;
  await withStore("readwrite", (store) =>
    run<undefined>(store, "readwrite", (s) => s.delete(id) as IDBRequest<undefined>),
  );
}
