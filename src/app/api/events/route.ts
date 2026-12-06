import { getLocalLibrary } from "@/lib/localLibrary";

export const dynamic = "force-dynamic";

// No-op for local-first - events aren't tracked
export async function POST() {
  return Response.json({ success: true });
}

export async function GET() {
  const library = await getLocalLibrary();
  return Response.json({ 
    events: [],
    stats: {
      totalPlays: library.stats.totalPlays,
      minutesListened: 0,
    }
  });
}
