#!/usr/bin/env node
// contact_sheet.mjs — build snapshots/contact-sheet.jpg from a rendered reel.
//
//   node contact_sheet.mjs --project <run>/video [--video renders/video.mp4] [--at 0.85]
//
// Reads each frame's start and duration from index.html, grabs one still per frame at --at
// (fraction of the frame, default 0.85: late enough that entrances have settled), saves them
// as snapshots/frame-NN.png and tiles them 3 across into snapshots/contact-sheet.jpg.
// Needs ffmpeg. Use it when HyperFrames' own snapshot step left no contact sheet.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const argv = process.argv.slice(2);
const flag = (name, def = null) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : def;
};
const die = (m) => {
  console.error(`✗ contact_sheet: ${m}`);
  process.exit(1);
};

const project = resolve(flag("project", "."));
const video = resolve(project, flag("video", "renders/video.mp4"));
const at = Number(flag("at", "0.85"));
if (!existsSync(video)) die(`video not found: ${video}`);
const indexPath = join(project, "index.html");
if (!existsSync(indexPath)) die(`index.html not found in ${project}`);

// Frame clips are the elements whose data-composition-id starts with a frame number ("01-…").
const html = readFileSync(indexPath, "utf8");
const frames = new Map();
for (const tag of html.match(/<[^>]*data-composition-id="\d{2}-[^"]*"[^>]*>/g) ?? []) {
  const id = tag.match(/data-composition-id="([^"]+)"/)[1];
  const start = Number(tag.match(/data-start="([\d.]+)"/)?.[1]);
  const dur = Number(tag.match(/data-duration="([\d.]+)"/)?.[1]);
  if (Number.isFinite(start) && Number.isFinite(dur) && !frames.has(id)) frames.set(id, { start, dur });
}
if (!frames.size) die("no frame clips (data-composition-id=\"NN-…\") with data-start and data-duration in index.html");

const snaps = join(project, "snapshots");
mkdirSync(snaps, { recursive: true });
const ff = (args) => {
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { stdio: "inherit" });
  if (r.error) die("ffmpeg not found on PATH");
  if (r.status !== 0) die(`ffmpeg failed: ${args.join(" ")}`);
};

const ordered = [...frames.entries()].sort((a, b) => a[1].start - b[1].start);
ordered.forEach(([id, { start, dur }], i) => {
  const t = (start + dur * at).toFixed(3);
  ff(["-ss", t, "-i", video, "-frames:v", "1", "-vf", "scale=360:640", join(snaps, `frame-${String(i + 1).padStart(2, "0")}.png`)]);
  console.log(`  frame ${i + 1} · ${id} · ${t}s`);
});

const rows = Math.ceil(ordered.length / 3);
ff([
  "-framerate", "1", "-i", join(snaps, "frame-%02d.png"),
  "-vf", `tile=3x${rows}:padding=8:color=white`, "-frames:v", "1", "-q:v", "2",
  join(snaps, "contact-sheet.jpg"),
]);
console.log(`✓ ${join(snaps, "contact-sheet.jpg")} (${ordered.length} frames)`);
