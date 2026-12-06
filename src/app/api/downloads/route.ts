import { getLocalLibrary } from "@/lib/localLibrary";

export const dynamic = "force-dynamic";

// Returns all tracks - they're all "downloads" in the local-first model
export async function GET() {
  const library = await getLocalLibrary();
  return Response.json(library.tracks.map(t => ({
    id: t.id,
    trackId: t.id,
    status: "ready",
    bytes: t.size,
    createdAt: t.createdAt,
  })));
}
