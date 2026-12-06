export const dynamic = "force-dynamic";

// Default settings for local-first mode
const DEFAULT_SETTINGS = {
  autoplay: "true",
  gapless: "true",
};

export async function GET() {
  return Response.json(DEFAULT_SETTINGS);
}

export async function PATCH() {
  // Settings are not persisted in local-first mode
  return Response.json({ success: true });
}
