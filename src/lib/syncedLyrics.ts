export type SyncedLyricLine = {
  time: number;
  text: string;
};

export function parseSyncedLyrics(value: string): SyncedLyricLine[] {
  const lines: SyncedLyricLine[] = [];

  for (const rawLine of value.split(/\r?\n/)) {
    const timestamps = [...rawLine.matchAll(/\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?\]/g)];
    if (!timestamps.length) continue;

    const text = rawLine.replace(/\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?\]/g, "").trim();
    if (!text) continue;

    for (const timestamp of timestamps) {
      const fraction = timestamp[3] ? Number(`0.${timestamp[3]}`) : 0;
      lines.push({
        time: Number(timestamp[1]) * 60 + Number(timestamp[2]) + fraction,
        text,
      });
    }
  }

  return lines.sort((a, b) => a.time - b.time);
}

export function getActiveLyricIndex(lines: SyncedLyricLine[], position: number): number {
  let activeIndex = -1;
  for (let index = 0; index < lines.length && lines[index].time <= position; index += 1) {
    activeIndex = index;
  }
  return activeIndex;
}
