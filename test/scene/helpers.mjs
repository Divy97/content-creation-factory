import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeWav, RATE } from "../../scripts/audio/wav.mjs";
import { toolEnv, hyperframesArgs } from "../../scripts/scene/hyperframes.mjs";
import { exec, ffmpeg } from "../../scripts/scene/media.mjs";
import { createRun } from "../../scripts/run/store.mjs";

export const FIXTURE = fileURLToPath(new URL("../fixtures/scene/rotli/", import.meta.url));
export const fixture = (name) => JSON.parse(readFileSync(join(FIXTURE, name), "utf8"));

/** True when the pinned HyperFrames can start here, which needs its package cached or a network. */
export async function hyperframesReady() {
  const res = await exec("npx", hyperframesArgs("--version"), { env: toolEnv(), timeout: 90000 }).catch(() => ({ code: 1 }));
  return res.code === 0;
}

/** Words spread evenly over each line: the exact timing a synthetic voice has. */
export function timingFor(script, starts) {
  const lines = script.lines.map((l, i) => {
    const words = l.text.split(/\s+/);
    const start = starts[i];
    const step = 0.32;
    return { id: l.id, start, end: Number((start + words.length * step).toFixed(2)), words: words.map((w, k) => ({ w, s: Number((start + k * step).toFixed(2)), e: Number((start + (k + 1) * step - 0.04).toFixed(2)) })) };
  });
  return { seconds: Number((lines.at(-1).end + 0.4).toFixed(2)), lines };
}

export function voiceFor(timing, file) {
  const out = new Float32Array(Math.ceil(timing.seconds * RATE));
  for (const l of timing.lines)
    for (const w of l.words) {
      const a = Math.round(w.s * RATE);
      const b = Math.round(w.e * RATE);
      for (let i = a; i < b && i < out.length; i++) out[i] = 0.25 * Math.sin((Math.PI * (i - a)) / (b - a)) * Math.sin((2 * Math.PI * 140 * (i - a)) / RATE);
    }
  writeWav(file, out);
}

/** A full-frame picture. With `blob` it is a cut-out: an orange ellipse on transparent. */
export async function picture(file, { color = "0x30405a", blob } = {}) {
  if (blob) {
    await ffmpeg(["-loglevel", "error", "-f", "lavfi", "-i", "color=c=black:s=540x960,format=rgba", "-vf", `geq=r=217:g=138:b=58:a='if(lt(hypot(X-${blob.x},Y-${blob.y}),${blob.r}),255,0)'`, "-frames:v", "1", file]);
  } else {
    await ffmpeg(["-loglevel", "error", "-f", "lavfi", "-i", `gradients=s=540x960:c0=${color}:c1=0x10162a:seed=3`, "-frames:v", "1", file]);
  }
}

export const MINI_SCRIPT = {
  title: "Mini",
  caption: "A mini run.",
  lines: [
    { id: "l1", text: "This is your vote, if you live in Bihar.", factIds: [], delivery: "" },
    { id: "l2", text: "In Bihar one MP speaks for about twenty two lakh people.", factIds: ["F1"], delivery: "" },
  ],
};
export const MINI_STYLE = { conceptId: "C01", name: "cut paper", style: "cut paper", palette: ["#0d1028", "#f1e3c3", "#d98a3a", "#b3261e", "#5b4a3d"], font: "Courier Prime", ref: "frames/peak-C01.png", peak: "p", hook: "h", end: "e" };
export const MINI_SHOTS = {
  shots: [
    {
      id: "s01", lines: ["l1"], technique: "layers",
      direction: { movement: "a hand lifts the rotli", light: "one low lamp", camera: "slow push in on the hand", sound: "a soft click on the lift" },
      scene: "a dark kitchen", key: "green",
      layers: [{ id: "hand", isolate: "the hand", depth: 0.6, enter: { type: "rise", at: { line: "l1", word: 0 }, dur: 0.8 }, moves: [{ at: { line: "l1", word: 4 }, dur: 0.5, y: -30, scale: 1.04 }], idle: "sway" }],
      camera: [{ at: { line: "l1", word: 0 }, zoom: 1.2, fx: 540, fy: 900, dur: 3, ease: "sine.inOut" }],
      lights: [{ type: "glow", at: { line: "l1", word: 5 }, dur: 0.5, x: 540, y: 800, r: 300, to: 1 }],
      labels: [{ id: "n1", style: "tag", kicker: "BIHAR", text: "22 lakh", sub: "people per MP", x: 70, y: 1000, w: 430, at: { line: "l1", word: 7 }, dur: 2, factIds: ["F1"] }],
      sfx: [{ name: "click", at: { line: "l1", word: 4 }, gain: 1 }],
    },
    {
      id: "s02", lines: ["l2"], technique: "data",
      direction: { movement: "bars grow one after another", light: "flat and dark", camera: "a slow pull back", sound: "a stamp on the big bar" },
      scene: "the empty dark kitchen",
      labels: [{ id: "n1", style: "title", text: "Who gets one MP", x: 90, y: 160, w: 900, at: { line: "l2", word: 0 }, dur: 3 }],
      marks: [{ id: "m1", type: "bars", x: 110, y: 420, w: 860, h: 500, at: { line: "l2", word: 2 }, dur: 2.5, items: [{ name: "Kerala", value: 12, text: "12 lakh", factIds: ["F1"] }, { name: "Bihar", value: 22, text: "22 lakh", hero: true, factIds: ["F1"] }] }],
      camera: [{ at: { line: "l2", frac: 0 }, zoom: 1.1, fx: 540, fy: 900, dur: 4 }],
      sfx: [{ name: "stamp", at: { line: "l2", word: 8 }, gain: 1 }, { name: "hush", at: { line: "l2", word: 0 }, dur: 0.5 }],
      transition: "whip",
    },
  ],
};

/** A run folder with the files the build reads: script, style, voice, shots and art. */
export async function miniRun({ shots = MINI_SHOTS, withArt = true } = {}) {
  const run = createRun(mkdtempSync(join(tmpdir(), "factory-scene-")), { lang: "en" });
  const dir = run.dir;
  mkdirSync(join(dir, "cuts/en-voice"), { recursive: true });
  mkdirSync(join(dir, "cuts/draft/assets"), { recursive: true });
  const timing = timingFor(MINI_SCRIPT, [0.3, 4.6]);
  run.write("script.json", MINI_SCRIPT);
  run.write("style.json", MINI_STYLE);
  run.write("brief.json", { topic: "t", proposition: "p.", audience: "a", lang: "en", seconds: 30, angle: "x", sourceUrls: [], mustSay: [] });
  run.write("ledger.json", { facts: [{ id: "F1", claim: "c", numbers: ["22"], confidence: "high", sources: [{ url: "https://example.com", quote: "q" }] }], views: [], mustSay: ["F1"] });
  run.write("cuts/en-voice/timing.json", timing);
  voiceFor(timing, join(dir, "cuts/en-voice/vo.wav"));
  run.write("cuts/draft/shots.json", shots);
  if (withArt) {
    await picture(join(dir, "cuts/draft/assets/s01.plate.png"));
    await picture(join(dir, "cuts/draft/assets/s01.layer.hand.png"), { blob: { x: 270, y: 640, r: 150 } });
    await picture(join(dir, "cuts/draft/assets/s02.plate.png"), { color: "0x24304a" });
    run.write("cuts/draft/assets.json", { "s01.plate": "cuts/draft/assets/s01.plate.png", "s01.layer.hand": "cuts/draft/assets/s01.layer.hand.png", "s02.plate": "cuts/draft/assets/s02.plate.png" });
  }
  return run;
}
