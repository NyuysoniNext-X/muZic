import { ytdlpVersion, remoteMode } from "@/lib/ytdlp";
import fs from "node:fs/promises";
import { AUDIO_DIR } from "@/lib/ytdlp";

export const dynamic = "force-dynamic";

export async function GET() {
  let storageOk = true;
  let trackCount = 0;
  
  try {
    const files = await fs.readdir(AUDIO_DIR);
    trackCount = files.filter(f => !f.startsWith(".") && !f.endsWith(".info.json")).length;
  } catch {
    storageOk = false;
  }
  
  const ytdlp = await ytdlpVersion();
  
  return Response.json({
    ok: storageOk,
    storage: storageOk ? "up" : "down",
    musicFolder: AUDIO_DIR,
    trackCount,
    ytdlp: ytdlp ?? "unavailable",
    downloader: remoteMode() ? "remote-api" : "local",
  });
}
