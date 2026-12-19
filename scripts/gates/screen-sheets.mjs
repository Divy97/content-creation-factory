// Motion contact sheets: the draft video at 2 frames per second, tiled 10 across and 4 down, so a critic can see what
// only shows in motion (doubled objects, jitter, half-drawn text, a black frame). This ffmpeg has no drawtext filter,
// so the time of each tile goes into a text file instead of onto the picture.
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const MOTION = { fps: 2, cols: 10, rows: 4, tileWidth: 216, padding: 4 };

/** The numbered sheets in `dir`, in order. */
export const sheetFiles = (dir) =>
  readdirSync(dir)
    .filter((f) => /^motion-\d+\.jpg$/.test(f))
    .sort((a, b) => parseInt(a.slice(7)) - parseInt(b.slice(7)))
    .map((f) => join(dir, f));

/**
 * Cuts `video` into numbered sheets `motion-1.jpg`, `motion-2.jpg`, ... in `dir` and writes `motion.txt` there.
 * Synchronous, because a stage builds its tasks synchronously.
 * @param {{ video: string, dir: string, spans?: {id: string, start: number, end: number}[] }} opts  spans name the shot at each tile
 * @returns {{ sheets: string[], times: number[], map: string }}
 */
export function motionSheets({ video, dir, spans = [] }) {
  const { fps, cols, rows, tileWidth, padding } = MOTION;
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (/^motion-\d+\.jpg$/.test(f)) rmSync(join(dir, f));
  const vf = `fps=${fps},showinfo,scale=${tileWidth}:-2,tile=${cols}x${rows}:padding=${padding}:margin=${padding}:color=0x202020`;
  const res = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-y", "-loglevel", "info", "-i", video, "-vf", vf, "-fps_mode", "vfr", "-q:v", "3", join(dir, "motion-%d.jpg")], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  if (res.error || res.status !== 0) throw new Error(`ffmpeg failed on the motion sheets: ${(res.error?.message ?? res.stderr.trim().split("\n").slice(-4).join(" | "))}`);
  // showinfo prints the time of every frame the tile filter receives, so the map is what ffmpeg did, not a guess.
  const times = [...res.stderr.matchAll(/Parsed_showinfo[^\n]*pts_time:\s*([0-9.]+)/g)].map((m) => Number(m[1]));
  const sheets = sheetFiles(dir);
  const per = cols * rows;
  if (!times.length || sheets.length !== Math.ceil(times.length / per)) throw new Error(`motion sheets do not match the frames: ${sheets.length} sheets for ${times.length} frames`);

  const shotAt = (t) => spans.find((s) => t >= s.start && t < s.end)?.id ?? spans.at(-1)?.id;
  const label = (t) => `${t.toFixed(1)} s${spans.length ? ` ${shotAt(t)}` : ""}`;
  const lines = [
    `Motion contact sheets, ${fps} frames per second. Each sheet is ${cols} tiles across and ${rows} down, read left to right, then top to bottom.`,
    `A tile is one frame, ${1 / fps} s after the tile before it. Time stamps below are seconds from the start of the video; the shot id follows.`,
  ];
  if (spans.length) lines.push("", `Shots: ${spans.map((s) => `${s.id} ${s.start.toFixed(1)} to ${s.end.toFixed(1)} s`).join(", ")}`);
  sheets.forEach((file, i) => {
    lines.push("", `${file.split("/").pop()} (frames ${i * per + 1} to ${Math.min((i + 1) * per, times.length)}):`);
    const mine = times.slice(i * per, (i + 1) * per);
    for (let r = 0; r * cols < mine.length; r++) lines.push(`  row ${r + 1}: ${mine.slice(r * cols, (r + 1) * cols).map(label).join(" | ")}`);
  });
  const map = join(dir, "motion.txt");
  writeFileSync(map, `${lines.join("\n")}\n`);
  return { sheets, times, map };
}
