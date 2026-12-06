import { exec } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import { AUDIO_DIR } from "@/lib/ytdlp";

const execAsync = promisify(exec);

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await fs.mkdir(AUDIO_DIR, { recursive: true }).catch(() => {});
    const command = process.platform === "win32"
      ? `explorer "${AUDIO_DIR}"`
      : process.platform === "darwin"
      ? `open "${AUDIO_DIR}"`
      : `xdg-open "${AUDIO_DIR}"`;
    
    await execAsync(command);
    return Response.json({ success: true });
  } catch {
    return Response.json({ error: "Could not open folder" }, { status: 500 });
  }
}
