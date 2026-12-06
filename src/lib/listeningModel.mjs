export function getListeningSummary(history, tracks) {
  const byId = new Map(tracks.map((track) => [track.id, track]));
  const artists = new Map();
  const songs = new Map();
  const recentIds = [];
  const seenRecent = new Set();
  let totalSeconds = 0;

  for (const entry of history) {
    const track = byId.get(entry.trackId);
    const seconds = Math.max(0, Number(entry.listenedSeconds) || 0);
    totalSeconds += seconds;
    if (!track) continue;

    const artist = artists.get(track.artist) ?? { name: track.artist, seconds: 0, plays: 0 };
    artist.seconds += seconds;
    artist.plays += 1;
    artists.set(track.artist, artist);

    const song = songs.get(track.id) ?? { id: track.id, title: track.title, artist: track.artist, seconds: 0, plays: 0 };
    song.seconds += seconds;
    song.plays += 1;
    songs.set(track.id, song);

    if (!seenRecent.has(track.id)) {
      recentIds.push(track.id);
      seenRecent.add(track.id);
    }
  }

  const rank = (a, b) => b.seconds - a.seconds || b.plays - a.plays;
  return {
    totalSeconds,
    topArtists: [...artists.values()].sort(rank).slice(0, 5),
    topTracks: [...songs.values()].sort(rank).slice(0, 5),
    recentIds,
  };
}

function seededShuffle(items, seed) {
  let value = seed || 1;
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    value = (value * 48271) % 2147483647;
    const target = value % (index + 1);
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

function daySeed(day) {
  return [...day].reduce((seed, character) => (seed * 31 + character.charCodeAt(0)) % 2147483647, 7);
}

export function buildDailyMixes(tracks, favoriteIds, history, day = new Date().toISOString().slice(0, 10)) {
  const byId = new Map(tracks.map((track) => [track.id, track]));
  const recentIds = [...new Set(history.map((entry) => entry.trackId))].filter((id) => byId.has(id));
  const favorites = [...new Set(favoriteIds)].filter((id) => byId.has(id));
  const pool = [...new Set([...recentIds, ...favorites])];
  if (pool.length === 0) return [];

  const seed = daySeed(day);
  const daily = seededShuffle(pool, seed);
  const recentBlend = seededShuffle([...recentIds, ...favorites.filter((id) => !recentIds.includes(id))], seed + 13);
  const favoritesRemix = seededShuffle([...favorites, ...recentIds.filter((id) => !favorites.includes(id))], seed + 29);
  return [
    { id: "daily-blend", name: "Daily Blend", description: "Favorites and recent listens, refreshed daily", trackIds: daily },
    { id: "on-repeat", name: "On Repeat", description: "Your recent rotation, with a few favorites", trackIds: recentBlend },
    { id: "favorites-remix", name: "Favorites Remix", description: "Liked tracks shuffled with familiar picks", trackIds: favoritesRemix },
  ].filter((mix) => mix.trackIds.length > 0);
}

export function moveQueueItem(queue, fromIndex, toIndex) {
  if (fromIndex < 0 || fromIndex >= queue.length || toIndex < 0 || toIndex >= queue.length || fromIndex === toIndex) {
    return queue;
  }
  const next = [...queue];
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}

export function insertQueueItemNext(queue, currentId, trackId) {
  const withoutTrack = queue.filter((id) => id !== trackId);
  const currentIndex = withoutTrack.indexOf(currentId);
  withoutTrack.splice(currentIndex < 0 ? 0 : currentIndex + 1, 0, trackId);
  return withoutTrack;
}
