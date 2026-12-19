import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mixAudio } from "../audio/mix.mjs";
import { audioPlan } from "./audio.mjs";
import { resolveFonts } from "./fonts.mjs";
import { cutoutShape } from "./media.mjs";
import { mix, roles } from "./palette.mjs";
import { makePlan } from "./timeline.mjs";

const TEMPLATES = fileURLToPath(new URL("../../templates/", import.meta.url));
const GRAIN = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420"><filter id="g"><feTurbulence type="fractalNoise" baseFrequency="0.035 0.6" numOctaves="3" seed="4" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0.16 0 0 0 0 0.11 0 0 0 0 0.06 0 0 0 0.42 -0.13"/></filter><filter id="s"><feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" seed="9" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1 0 0 0 0 0.97 0 0 0 0 0.9 0 0 0 0.5 -0.17"/></filter><rect width="420" height="420" filter="url(#g)"/><rect width="420" height="420" filter="url(#s)"/></svg>',
)}")`;

const alpha = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, "0");
const copy = (from, to) => copyFileSync(from, to, constants.COPYFILE_FICLONE);
const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function cssVars(c, stack) {
  return Object.entries({
    font: stack, ink: c.ink, paper: c.paper, night: c.night, "night-half": alpha(c.night, 0.62),
    scrim: alpha(c.night, 0.62), "scrim-soft": alpha(c.night, 0.26),
    accent: c.accent, "accent-bright": c.accentBright, plain: c.plain, "plain-on-paper": c.plainOnPaper,
    caption: mix(c.paper, "#ffffff", 0.5), "caption-hot": c.captionHot, "board-hi": c.boardHi, "board-lo": c.boardLo, grain: GRAIN,
  }).map(([k, v]) => `--${k}: ${v};`).join(" ");
}

/**
 * Writes a HyperFrames project.
 * @param {{ dir: string, shots: object[], timing: object, source?: object, style: object, images: Record<string, string>,
 *   voice: string, title?: string, lang?: string, fontCache: string, log?: (s: string) => void }} o  `images` maps "<shot>.<part>" to absolute files
 */
export async function writeProject({ dir, shots, timing, source, style, images, voice, title = "", lang = "en", fontCache, log = () => {} }) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, "assets"), { recursive: true });
  mkdirSync(join(dir, "fonts"), { recursive: true });

  const ids = new Set(shots.map((s) => s.id));
  const art = {};
  await Promise.all(
    Object.entries(images).filter(([key]) => ids.has(key.split(".")[0])).map(async ([key, file]) => {
      const name = `${key.replace(/[^\w.-]+/g, "_")}${/\.\w+$/.exec(basename(file))?.[0] ?? ".png"}`;
      copy(file, join(dir, "assets", name));
      art[key] = { src: `assets/${name}`, ...(key.split(".")[1] === "layer" ? await cutoutShape(file) : {}) };
    }),
  );

  const colors = roles(style.palette ?? []);
  const type = await resolveFonts({ family: style.font, lang, cache: fontCache, log });
  for (const file of type.files) copy(file, join(dir, "fonts", basename(file)));

  const plan = makePlan({ shots, timing, source, art, colors, fonts: type.fonts, title, lang });
  const slots = {
    lang, title: escapeHtml(title), seconds: String(plan.seconds), fontFaces: type.css, vars: cssVars(colors, type.stack),
    plan: JSON.stringify(plan).replace(/</g, "\\u003c"),
  };
  const shell = readFileSync(join(TEMPLATES, "index.html"), "utf8");
  writeFileSync(join(dir, "index.html"), shell.replace(/\{\{(\w+)\}\}/g, (_, k) => slots[k]));
  for (const file of ["scene.css", "engine.js", "vendor/gsap.min.js"]) copy(join(TEMPLATES, file), join(dir, basename(file)));

  const sound = audioPlan(plan);
  const level = await mixAudio({ voice, ...sound, out: join(dir, "assets", "mix.wav"), dir: join(dir, "assets") });
  log(`mix ${level.lufs} LUFS, true peak ${level.peak} dB`);
  return { plan, art, sound, level };
}

/** Problems with the art that the plan cannot see. */
export function artProblems(shots, art) {
  const out = [];
  const need = (key) => art[key] || out.push(`${key}: no image in assets.json`);
  for (const s of shots) {
    if (s.technique === "layers") need(`${s.id}.plate`);
    for (const p of s.technique === "stopmotion" ? s.poses : []) need(`${s.id}.pose.${p.id}`);
    for (const l of s.layers ?? []) {
      const key = `${s.id}.layer.${l.id}`;
      if (!need(key)) continue;
      if (art[key]?.empty) out.push(`${key}: the cut-out is empty`);
      if (art[key]?.full) out.push(`${key}: the cut-out fills the frame, so its background was not removed`);
    }
  }
  return out;
}

export const fileAt = (run, rel) => (existsSync(run.path(rel)) ? run.path(rel) : null);
