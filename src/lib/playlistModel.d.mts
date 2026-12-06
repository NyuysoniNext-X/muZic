export function isPlaylistUrl(value: string): boolean;

export function normalizePlaylistPayload(
  payload: unknown,
  sourceUrl: string,
): {
  id: string;
  name: string;
  description: string;
  cover: string;
  sourceUrl: string;
  entries: Array<{
    id: string;
    title: string;
    artist: string;
    duration: number;
    thumbnail: string;
    url: string;
    position: number;
  }>;
};
