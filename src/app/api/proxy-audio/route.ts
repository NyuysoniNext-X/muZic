import { remoteMode } from "@/lib/ytdlp";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const UPSTREAM_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

export async function GET(request: Request) {
  if (!remoteMode()) {
    return Response.json({ error: "Remote downloader is not configured" }, { status: 404 });
  }

  const target = new URL(request.url).searchParams.get("u") ?? "";
  if (!/^https?:\/\//i.test(target) || target.length > 4000) {
    return Response.json({ error: "Invalid upstream URL" }, { status: 400 });
  }

  try {
    const upstream = await fetch(target, {
      redirect: "follow",
      headers: {
        "User-Agent": UPSTREAM_UA,
        "Accept": "audio/*,video/*,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(240_000),
    });
    if (!upstream.ok || !upstream.body) {
      return Response.json({ error: `Upstream error (${upstream.status})` }, { status: 502 });
    }

    const headers = new Headers({
      "Content-Type": upstream.headers.get("content-type") ?? "audio/mpeg",
      "Cache-Control": "no-store",
    });
    const length = upstream.headers.get("content-length");
    if (length) headers.set("Content-Length", length);

    return new Response(upstream.body, { status: 200, headers });
  } catch {
    return Response.json({ error: "Could not reach the download source" }, { status: 502 });
  }
}
