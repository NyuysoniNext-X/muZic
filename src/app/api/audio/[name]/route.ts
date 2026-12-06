import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { AUDIO_DIR } from "@/lib/ytdlp";

export const dynamic = "force-dynamic";

const MIME: Record<string, string> = {
  ".m4a": "audio/mp4",
  ".mp4": "audio/mp4",
  ".webm": "audio/webm",
  ".opus": "audio/ogg",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".aac": "audio/aac",
  ".wav": "audio/wav",
  ".flac": "audio/flac",
};

function toWebStream(stream: fs.ReadStream): ReadableStream<Uint8Array> {
  return Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const { name } = await params;
  if (!/^[A-Za-z0-9._-]+$/.test(name) || name.includes("..")) {
    return Response.json({ error: "Invalid file name" }, { status: 400 });
  }

  const filePath = path.join(AUDIO_DIR, name);
  if (!filePath.startsWith(AUDIO_DIR + path.sep)) {
    return Response.json({ error: "Invalid file name" }, { status: 400 });
  }

  let stat: Awaited<ReturnType<typeof fsp.stat>>;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return Response.json({ error: "File not found" }, { status: 404 });
  }
  if (!stat.isFile()) {
    return Response.json({ error: "Not a file" }, { status: 404 });
  }

  const contentType = MIME[path.extname(name).toLowerCase()] ?? "application/octet-stream";
  const baseHeaders = {
    "Content-Type": contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=31536000, immutable",
  };

  const range = request.headers.get("range");
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (match) {
      let start: number;
      let end: number;
      if (match[1] === "") {
        const suffix = Number(match[2]);
        start = Math.max(0, stat.size - suffix);
        end = stat.size - 1;
      } else {
        start = Number(match[1]);
        end = match[2] === "" ? stat.size - 1 : Math.min(Number(match[2]), stat.size - 1);
      }
      if (!Number.isFinite(start) || start < 0 || start >= stat.size || start > end) {
        return new Response(null, {
          status: 416,
          headers: { ...baseHeaders, "Content-Range": `bytes */${stat.size}` },
        });
      }
      return new Response(toWebStream(fs.createReadStream(filePath, { start, end })), {
        status: 206,
        headers: {
          ...baseHeaders,
          "Content-Range": `bytes ${start}-${end}/${stat.size}`,
          "Content-Length": String(end - start + 1),
        },
      });
    }
  }

  return new Response(toWebStream(fs.createReadStream(filePath)), {
    headers: { ...baseHeaders, "Content-Length": String(stat.size) },
  });
}
