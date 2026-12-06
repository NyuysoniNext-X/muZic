import { getLocalLibrary, AUDIO_DIR } from "@/lib/localLibrary";
import { readLocalState, updateLocalState, type LocalState } from "@/lib/localState";

export const dynamic = "force-dynamic";

export async function GET() {
  const state = await readLocalState(AUDIO_DIR);
  return Response.json(state.playlists);
}

export async function POST(request: Request) {
  let body: { name: string; description?: string; trackIds?: string[]; cover?: string; sourceUrl?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { name, description = "", trackIds = [], cover = "", sourceUrl } = body;
  if (!name?.trim()) {
    return Response.json({ error: "Playlist name is required" }, { status: 400 });
  }

  const now = new Date().toISOString();
  const playlist = {
    id: `pl-${Date.now()}`,
    name: name.trim(),
    description: description.trim(),
    accent: "#8b5cf6",
    trackIds,
    createdAt: now,
    cover,
    sourceUrl,
    status: "ready" as const,
    expectedTracks: trackIds.length,
  };

  await updateLocalState(AUDIO_DIR, (state: LocalState) => ({
    ...state,
    playlists: [...state.playlists, playlist],
  }));

  return Response.json({ playlist });
}
