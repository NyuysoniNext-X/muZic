import { AUDIO_DIR } from "@/lib/ytdlp";
import { readLocalState, updateLocalState, type LocalState } from "@/lib/localState";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const state = await readLocalState(AUDIO_DIR);
  const playlist = state.playlists.find((p) => p.id === id);
  if (!playlist) {
    return Response.json({ error: "Playlist not found" }, { status: 404 });
  }
  return Response.json(playlist);
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  let body: Partial<{ name: string; description: string; trackIds: string[]; cover: string }>;
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const updated = await updateLocalState(AUDIO_DIR, (state: LocalState) => {
    const index = state.playlists.findIndex((p) => p.id === id);
    if (index === -1) {
      throw new Error("Playlist not found");
    }
    const updated = { ...state.playlists[index], ...body };
    return {
      ...state,
      playlists: [
        ...state.playlists.slice(0, index),
        updated,
        ...state.playlists.slice(index + 1),
      ],
    };
  });

  const playlist = updated.playlists.find((p) => p.id === id);
  if (!playlist) {
    return Response.json({ error: "Playlist not found" }, { status: 404 });
  }
  return Response.json({ playlist });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const updated = await updateLocalState(AUDIO_DIR, (state: LocalState) => ({
    ...state,
    playlists: state.playlists.filter((p) => p.id !== id),
  }));

  const playlist = updated.playlists.find((p) => p.id === id);
  if (playlist) {
    return Response.json({ error: "Playlist not found" }, { status: 404 });
  }
  return Response.json({ success: true });
}
