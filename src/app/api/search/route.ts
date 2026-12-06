import { searchSongs, ytdlpVersion } from "@/lib/ytdlp";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const query = params.get("q")?.trim() ?? "";
  const kind = params.get("kind") === "video" ? "video" : "song";
  if (query.length < 2 || query.length > 200) {
    return Response.json({ error: "Search query must be between 2 and 200 characters" }, { status: 400 });
  }
  if (!(await ytdlpVersion())) {
    return Response.json({ error: "yt-dlp is not installed on this server" }, { status: 503 });
  }
  try {
    const results = await searchSongs(query, 10, kind);
    return Response.json({ results });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Search failed";
    return Response.json({ error: `Search failed: ${message}` }, { status: 502 });
  }
}
