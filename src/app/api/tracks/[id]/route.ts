import { deleteTrack, scanMusicFolder } from "@/lib/localLibrary";
import { AUDIO_DIR } from "@/lib/ytdlp";
import fs from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  
  try {
    // Find the track file
    const files = await fs.readdir(AUDIO_DIR);
    const trackFile = files.find((f) => {
      if (f.endsWith(".info.json")) return false;
      const stem = f.replace(/\.[^.]+$/, "");
      return stem === id || stem === `yt-${id}` || f.startsWith(`${id}.`);
    });
    
    if (!trackFile) {
      return Response.json({ error: "Track not found" }, { status: 404 });
    }
    
    const deleted = await deleteTrack(trackFile);
    if (!deleted) {
      return Response.json({ error: "Failed to delete track" }, { status: 500 });
    }
    
    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: "Failed to delete track" }, { status: 500 });
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const tracks = await scanMusicFolder();
  const track = tracks.find(t => t.id === id);
  
  if (!track) {
    return Response.json({ error: "Track not found" }, { status: 404 });
  }
  
  return Response.json(track);
}
