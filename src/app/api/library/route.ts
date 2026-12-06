import { getLocalLibrary } from "@/lib/localLibrary";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json(await getLocalLibrary());
  } catch {
    return Response.json({ error: "Unable to load library" }, { status: 500 });
  }
}
