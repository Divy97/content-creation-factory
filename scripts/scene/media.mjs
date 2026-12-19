import { spawn } from "node:child_process";

/** Runs a program. Resolves to { code, stdout, stderr } and never throws on a bad exit code. */
export function exec(cmd, args, { input, cwd, env, timeout } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, env: env ?? process.env, timeout, stdio: ["pipe", "pipe", "pipe"] });
    const out = [];
    const err = [];
    child.stdout.on("data", (d) => out.push(d));
    child.stderr.on("data", (d) => err.push(d));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout: Buffer.concat(out), stderr: Buffer.concat(err).toString() }));
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

export async function ffmpeg(args, options) {
  const res = await exec("ffmpeg", ["-hide_banner", "-nostdin", "-y", ...args], options);
  if (res.code !== 0) throw new Error(`ffmpeg failed: ${res.stderr.trim().split("\n").slice(-4).join(" | ")}`);
  return res;
}

export async function probe(file) {
  const res = await exec("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,duration", "-of", "json", file]);
  if (res.code !== 0) throw new Error(`cannot read ${file}`);
  const info = JSON.parse(res.stdout);
  const video = info.streams.find((s) => s.codec_type === "video");
  return { seconds: Number(info.format.duration), width: video?.width, height: video?.height, audio: info.streams.some((s) => s.codec_type === "audio") };
}

const THUMB = { w: 108, h: 192 };

/** What a full-frame cut-out occupies, which canvas edges it runs off, and the point it should turn around. */
export async function cutoutShape(file) {
  const { w, h } = THUMB;
  const vf = `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,format=rgba,alphaextract,scale=${w}:${h}:flags=area`;
  const { stdout } = await ffmpeg(["-loglevel", "error", "-i", file, "-vf", vf, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"]);
  return shapeOf(stdout, w, h, 1080 / w);
}

export function shapeOf(alpha, w, h, scale) {
  const solid = (x, y) => alpha[y * w + x] > 110;
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  const edges = { left: [], right: [], top: [], bottom: [] };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!solid(x, y)) continue;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
      if (x === 0) edges.left.push(y);
      if (x === w - 1) edges.right.push(y);
      if (y === 0) edges.top.push(x);
      if (y === h - 1) edges.bottom.push(x);
    }
  if (x1 < 0) return { empty: true, full: false, box: { x: 0, y: 0, w: w * scale, h: h * scale }, touch: [], pivot: { x: (w * scale) / 2, y: (h * scale) / 2 } };
  const box = { x: x0 * scale, y: y0 * scale, w: (x1 - x0 + 1) * scale, h: (y1 - y0 + 1) * scale };
  const touch = Object.keys(edges).filter((e) => edges[e].length > 1);
  const mean = (list) => (list.reduce((a, b) => a + b, 0) / list.length) * scale;
  let pivot = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
  if (touch.length) {
    const main = touch.includes("bottom") ? "bottom" : touch.reduce((a, b) => (edges[b].length > edges[a].length ? b : a));
    const along = mean(edges[main]);
    pivot = { left: { x: 0, y: along }, right: { x: w * scale, y: along }, top: { x: along, y: 0 }, bottom: { x: along, y: h * scale } }[main];
  }
  const filled = alpha.reduce((n, a) => n + (a > 110 ? 1 : 0), 0) / alpha.length;
  return { empty: filled < 0.0005, full: filled > 0.97, box, touch, pivot };
}
