import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ffmpeg } from "./media.mjs";

/** One frame per shot, taken once its labels have landed. Writes each frame as a jpg and one tiled sheet. */
export async function contactSheet({ video, spans, framesDir, sheet, cell = [288, 512], columns = 6 }) {
  mkdirSync(framesDir, { recursive: true });
  const tmp = mkdtempSync(join(tmpdir(), "factory-sheet-"));
  try {
    const [w, h] = cell;
    const names = [];
    for (const [i, span] of spans.entries()) {
      const at = Math.max(0, span.start + (span.end - span.start) * 0.6);
      const name = `${span.id}.jpg`;
      await ffmpeg(["-loglevel", "error", "-ss", at.toFixed(3), "-i", video, "-frames:v", "1", "-q:v", "3", join(framesDir, name)]);
      await ffmpeg(["-loglevel", "error", "-i", join(framesDir, name), "-vf", `scale=${w}:${h}`, "-frames:v", "1", join(tmp, `${String(i).padStart(3, "0")}.png`)]);
      names.push(name);
    }
    const cols = Math.min(columns, spans.length);
    const rows = Math.ceil(spans.length / cols);
    await ffmpeg(["-loglevel", "error", "-framerate", "1", "-i", join(tmp, "%03d.png"), "-vf", `tile=${cols}x${rows}:padding=6:color=0x202020`, "-frames:v", "1", "-q:v", "4", sheet]);
    return names;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
