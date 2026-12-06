// Generates the album cover art referenced by the seed data.
// public/covers/ was missing; writes PNG-encoded files with .jpg names
// (browsers sniff the actual bytes, so they render fine).
// Usage: node scripts/gen-covers.mjs
import zlib from "node:zlib";
import fs from "node:fs";
import path from "node:path";

const SIZE = 512;
const OUT = path.join(process.cwd(), "public", "covers");

const COVERS = [
  { file: "neon-bloom.jpg", a: [215, 255, 87], b: [20, 24, 30] },
  { file: "midnight-transit.jpg", a: [99, 214, 255], b: [12, 16, 34] },
  { file: "solar-drift.jpg", a: [255, 138, 91], b: [34, 16, 12] },
  { file: "velvet-static.jpg", a: [231, 122, 217], b: [24, 12, 26] },
  { file: "nocturne.jpg", a: [169, 166, 255], b: [14, 14, 30] },
  { file: "afterglow.jpg", a: [79, 227, 207], b: [10, 22, 22] },
];

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter: none
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function render(accent, base) {
  const px = Buffer.alloc(SIZE * SIZE * 4);
  const cx = SIZE * 0.62, cy = SIZE * 0.38;
  const maxDist = Math.hypot(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4;
      const nx = x / SIZE, ny = y / SIZE;
      // diagonal gradient base
      const g = (nx * 0.6 + ny * 0.4);
      let r = base[0] + (accent[0] - base[0]) * g * 0.35;
      let gg = base[1] + (accent[1] - base[1]) * g * 0.35;
      let b = base[2] + (accent[2] - base[2]) * g * 0.35;
      // radial glow
      const d = Math.hypot(x - cx, y - cy) / maxDist;
      const glow = Math.max(0, 1 - d * 2.1) ** 2;
      r += accent[0] * glow * 0.55;
      gg += accent[1] * glow * 0.55;
      b += accent[2] * glow * 0.55;
      // ring
      const ring = Math.abs(d - 0.28) < 0.012 ? 0.5 : 0;
      r += accent[0] * ring; gg += accent[1] * ring; b += accent[2] * ring;
      // subtle noise grain
      const n = ((x * 73856093) ^ (y * 19349663)) % 17 / 17 - 0.5;
      px[i] = Math.min(255, Math.max(0, r + n * 8));
      px[i + 1] = Math.min(255, Math.max(0, gg + n * 8));
      px[i + 2] = Math.min(255, Math.max(0, b + n * 8));
      px[i + 3] = 255;
    }
  }
  return px;
}

fs.mkdirSync(OUT, { recursive: true });
for (const { file, a, b } of COVERS) {
  fs.writeFileSync(path.join(OUT, file), encodePng(SIZE, SIZE, render(a, b)));
  console.log("wrote", file);
}
