export type ListeningEntry = {
  trackId: string;
  playedAt: string;
  listenedSeconds: number;
};

export type ListeningTrack = {
  id: string;
  title: string;
  artist: string;
};

export function getListeningSummary(history: ListeningEntry[], tracks: ListeningTrack[]): {
  totalSeconds: number;
  topArtists: { name: string; seconds: number; plays: number }[];
  topTracks: { id: string; title: string; artist: string; seconds: number; plays: number }[];
  recentIds: string[];
};

export function buildDailyMixes<T extends ListeningTrack>(
  tracks: T[],
  favoriteIds: string[],
  history: ListeningEntry[],
  day?: string,
): { id: string; name: string; description: string; trackIds: string[] }[];

export function moveQueueItem(queue: string[], fromIndex: number, toIndex: number): string[];
export function insertQueueItemNext(queue: string[], currentId: string, trackId: string): string[];
