import type { CSSProperties, ReactNode } from "react";

export type IconName =
  | "play" | "pause" | "prev" | "next" | "shuffle" | "repeat" | "repeatOne"
  | "heart" | "download" | "downloaded" | "search" | "plus" | "more" | "volume"
  | "mute" | "speed" | "timer" | "loop" | "queue" | "library" | "settings"
  | "wifi" | "wifiOff" | "upload" | "check" | "x" | "trash" | "chevronDown"
  | "chevronRight" | "menu" | "sparkles" | "headphones" | "disc" | "activity"
  | "layers" | "database" | "server" | "monitor" | "clock" | "zap" | "edit"
  | "folder" | "arrowUpRight" | "minus" | "signal" | "cloud" | "list"
  | "music" | "info" | "skipBack" | "skipForward" | "volumeX";

const paths: Record<IconName, ReactNode> = {
  play: <path d="m8 5 11 7-11 7V5Z" fill="currentColor" stroke="none" />,
  pause: <><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none" /><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none" /></>,
  prev: <><path d="M19 20V4L7 12l12 8Z" fill="currentColor" stroke="none" /><rect x="4" y="4" width="2.5" height="16" rx="1" fill="currentColor" stroke="none" /></>,
  next: <><path d="M5 4v16l12-8L5 4Z" fill="currentColor" stroke="none" /><rect x="17.5" y="4" width="2.5" height="16" rx="1" fill="currentColor" stroke="none" /></>,
  shuffle: <><path d="M3 6h3.5c4 0 5.5 12 10 12H21M18 15l3 3-3 3M3 18h3.5c1.6 0 2.8-2 3.8-4.3M14 9.4C15 7.4 16 6 17.5 6H21M18 3l3 3-3 3" /></>,
  repeat: <><path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" /></>,
  repeatOne: <><path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" /><path d="M11 10h2v5M10 13h4" /></>,
  heart: <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.7-7.5 1.1-1.1a5.5 5.5 0 0 0 0-7.8Z" />,
  download: <><path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v3h16v-3" /></>,
  downloaded: <><path d="M4 17v3h16v-3M12 3v12m0 0 4-4m-4 4-4-4" /><path d="m4 4 16 16" opacity=".35" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m16 16 5 5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  more: <><circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" /></>,
  volume: <><path d="M11 5 6 9H3v6h3l5 4V5ZM15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12" /></>,
  mute: <><path d="M11 5 6 9H3v6h3l5 4V5ZM16 9l5 6m0-6-5 6" /></>,
  speed: <><path d="M12 14 16 9" /><path d="M4.2 18a9 9 0 1 1 15.6 0" /><circle cx="12" cy="14" r="1.5" fill="currentColor" stroke="none" /></>,
  timer: <><circle cx="12" cy="13" r="8" /><path d="M12 13V8M9 2h6M12 5V2" /></>,
  loop: <><path d="M4 9a6 6 0 0 1 6-6h5l-3-3m3 3-3 3" /><path d="M20 15a6 6 0 0 1-6 6H9l3 3m-3-3 3-3" /></>,
  queue: <><path d="M4 6h11M4 12h11M4 18h7M17 13v7l5-3.5-5-3.5Z" /></>,
  library: <><rect x="3" y="4" width="4" height="16" rx="1" /><rect x="9" y="4" width="4" height="16" rx="1" /><path d="m17 5 3 14" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2 2-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-3v-.2a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1-2-2 .1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H3v-3h.2a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1 2-2 .1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.6V3h3v.2a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1 2 2-.1.1a1.7 1.7 0 0 0-.3 1.9V10a1.7 1.7 0 0 0 1.6 1h.2v3h-.2a1.7 1.7 0 0 0-1.6 1Z" /></>,
  wifi: <><path d="M2 8.8a16 16 0 0 1 20 0M5.5 12.5a11 11 0 0 1 13 0M9 16a6 6 0 0 1 6 0" /><circle cx="12" cy="20" r="1" fill="currentColor" stroke="none" /></>,
  wifiOff: <><path d="M2 9a16 16 0 0 1 8-3.8M15 5.5a16 16 0 0 1 7 3.3M5.5 12.5a11 11 0 0 1 5-2.3M9 16a6 6 0 0 1 6 0M3 3l18 18" /></>,
  upload: <><path d="M12 17V5m0 0L8 9m4-4 4 4M4 17v3h16v-3" /></>,
  check: <path d="m4 12 5 5L20 6" />,
  x: <path d="M5 5 19 19M19 5 5 19" />,
  trash: <><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6" /></>,
  chevronDown: <path d="m6 9 6 6 6-6" />,
  chevronRight: <path d="m9 6 6 6-6 6" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  sparkles: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 17l.8 2.2L22 20l-2.2.8L19 23l-.8-2.2L16 20l2.2-.8L19 17Z" /></>,
  headphones: <><path d="M4 14v-2a8 8 0 0 1 16 0v2" /><rect x="2" y="13" width="5" height="8" rx="2" /><rect x="17" y="13" width="5" height="8" rx="2" /></>,
  disc: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3" /><path d="M12 3a9 9 0 0 1 9 9" /></>,
  activity: <path d="M2 12h4l3-8 5 16 3-8h5" />,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5ZM3 13l9 5 9-5M3 17l9 5 9-5" /></>,
  database: <><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>,
  server: <><rect x="3" y="4" width="18" height="7" rx="2" /><rect x="3" y="13" width="18" height="7" rx="2" /><path d="M7 7.5h.01M7 16.5h.01M11 7.5h5M11 16.5h5" /></>,
  monitor: <><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  zap: <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />,
  edit: <><path d="m4 20 4.5-1 10-10-3.5-3.5-10 10L4 20ZM14.5 5.5 18 2l4 4-3.5 3.5" /></>,
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />,
  arrowUpRight: <path d="M7 17 17 7M8 7h9v9" />,
  minus: <path d="M5 12h14" />,
  signal: <><path d="M4 20v-4M9 20v-8M14 20V8M19 20V4" /></>,
  cloud: <path d="M7 18h11a4 4 0 0 0 .6-8A6 6 0 0 0 7 9.5 4.3 4.3 0 0 0 7 18Z" />,
  list: <><path d="M8 6h13M8 12h13M8 18h13" /><circle cx="4" cy="6" r="1" fill="currentColor" /><circle cx="4" cy="12" r="1" fill="currentColor" /><circle cx="4" cy="18" r="1" fill="currentColor" /></>,
  music: <><circle cx="5.5" cy="17.5" r="2.5" /><circle cx="17.5" cy="15.5" r="2.5" /><path d="M8 17V5l12-2v12" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></>,
  skipBack: <><path d="M11 19V5L3 12l8 7Z" fill="currentColor" stroke="none" /><path d="M21 5v14" /></>,
  skipForward: <><path d="M13 5v14l8-7-8-7Z" fill="currentColor" stroke="none" /><path d="M3 5v14" /></>,
  volumeX: <><path d="M11 5 6 9H3v6h3l5 4V5ZM16 9l5 6m0-6-5 6" /></>,
};

export function Icon({
  name,
  size = 20,
  className = "",
  strokeWidth = 1.7,
  style,
}: {
  name: IconName;
  size?: number;
  className?: string;
  strokeWidth?: number;
  style?: CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}
