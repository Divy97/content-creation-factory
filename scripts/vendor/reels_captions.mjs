#!/usr/bin/env node
// Move the HyperFrames caption band into the Instagram Reels safe box.
// HyperFrames puts captions at the bottom ~17% (y 1600–1920 on 1080×1920), where
// Instagram draws its own caption and audio label. Studio puts them at y 1380–1500,
// the bottom of the safe box (references/storyboard.md § Instagram safe zones).
//
//   node reels_captions.mjs --project <video dir>
//
// Run it after every captions build: the captions step rewrites captions.html.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const BAND_TOP = 1380;
const BAND_HEIGHT = 120;

const args = process.argv.slice(2);
const i = args.indexOf("--project");
const project = resolve(i >= 0 && args[i + 1] ? args[i + 1] : ".");
const file = join(project, "compositions", "captions.html");
if (!existsSync(file)) {
  console.log("✓ reels_captions: no compositions/captions.html, so the reel has no captions");
  process.exit(0);
}

let html = readFileSync(file, "utf8");
if (!/data-height="1920"/.test(html)) {
  console.log("✓ reels_captions: not a 1080×1920 reel, left as it is");
  process.exit(0);
}
const before = html;
html = html
  .replace(/--cap-band-top:\s*\d+px;/g, `--cap-band-top: ${BAND_TOP}px;`)
  .replace(/--cap-band-height:\s*\d+px;/g, `--cap-band-height: ${BAND_HEIGHT}px;`);

// The caption stage must read the band from the variables, or the move above does nothing.
const stage = html.match(/\.caption-stage\s*\{[^}]*\}/)?.[0] ?? "";
if (!/top:\s*var\(--cap-band-top/.test(stage)) {
  console.error(
    "✗ reels_captions: .caption-stage does not use var(--cap-band-top); set its top to " +
      `${BAND_TOP}px and its height to ${BAND_HEIGHT}px in the caption skin, then rebuild captions`,
  );
  process.exit(1);
}
if (!/--cap-band-top:/.test(html)) {
  console.error("✗ reels_captions: no --cap-band-top variable found in captions.html");
  process.exit(1);
}

if (html !== before) writeFileSync(file, html);
console.log(`✓ reels_captions: caption band at y ${BAND_TOP}–${BAND_TOP + BAND_HEIGHT}${html === before ? " (already set)" : ""}`);
