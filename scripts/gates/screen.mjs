// The on-screen gate: what the viewer sees, checked from shots.json and the voice timing, before any render.
// Three rules, each written as an instruction the director can act on:
//   a. a label must not repeat what the voice says around it,
//   b. two labels must not sit on each other,
//   c. a label must not touch the caption.
// The geometry follows templates/engine.js: labels are placed by keepClear() and clamped to the canvas,
// and the caption is the band in CAPTION_BAND. CLI: node screen.mjs <run dir> <cut id>
//                                                     node screen.mjs --shots <shots.json> --timing <timing.json>
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runAccount, withAccount } from "../account.mjs";
import { resolveAnchor } from "../scene/anchors.mjs";
import { captionGroups } from "../scene/captions.mjs";
import { shotSpans } from "../scene/timeline.mjs";
import { CANVAS, CAPTION_BAND, KICKER_HEIGHT, LABEL_HEIGHT, SUB_HEIGHT } from "../run/validate.mjs";

export const SCREEN = {
  window: 1.5, // seconds either side of a label in which spoken words count as "said at the same moment"
  minWord: 4, // shorter words are never a repeat
  share: 0.5, // a label repeats the voice when at least this share of its content words are spoken in the window
  gap: 12, // a label closer than this to the caption band touches it. The engine itself leaves 16.
  engineGap: 16, // keepClear() in engine.js
  margin: 70, // keepClear() clamps a label this far inside the canvas
  boxTolerance: 24, // px of overlap between two label boxes that is ignored
  timeTolerance: 0.2, // seconds of overlap between two labels that is ignored
};
// The end card is the one label that may say what the voice says: "Follow for more" under a spoken "follow for more".
const CALL_TO_ACTION = /\b(follow|share|subscribe|save|like|comment)\b/i;
const HALF = { cut: 0, fade: 0.22, whip: 0.2 }; // engine.js transitions: how long the neighbour stays on screen
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

// Words that carry no information of their own. "more" is deliberately not here: "More say?" is a repeat.
const STOP = new Set(
  ("this that with from have been were they them then than what when will your into over also very much many some such each both just " +
    "their there these those which while about after before being does done only even ever here where would could should shall might must " +
    "like make made said says same still because again once upon onto yours ours mine itself").split(" "),
);

const words = (text) => (String(text ?? "").replace(/\*/g, "").toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? []);

/** A light stem: "growers", "growing" and "grow" meet, so do "faster" and "fast", "states" and "state". */
export function stem(word) {
  let w = word;
  for (const suffix of ["ing", "ers", "er", "ed", "es", "ly", "s"]) {
    if (w.length - suffix.length >= 3 && w.endsWith(suffix)) {
      w = w.slice(0, -suffix.length);
      break;
    }
  }
  return w.length > 3 && w.endsWith("e") ? w.slice(0, -1) : w;
}

/** The content words of a piece of text: stemmed, long enough, not a stopword. Returns [{ word, stem }]. */
export function contentWords(text) {
  return words(text)
    .filter((w) => [...w].length >= SCREEN.minWord && !STOP.has(w))
    .map((word) => ({ word, stem: stem(word) }));
}

// ---- geometry, as the engine does it ----

// How wide a character of the bold display font is, as a share of the font size. Calibrated on real renders.
const GLYPH = 0.56;

/** The height of a label box the engine will lay out, in px. The larger of the build's table and an estimate of the text. */
export function labelHeight(l) {
  const w = l.w ?? 900;
  const chars = Math.max(1, [...String(l.text ?? "").replace(/\*/g, "")].length);
  const kicker = l.kicker ? KICKER_HEIGHT : 0;
  const sub = l.sub ? SUB_HEIGHT : 0;
  const base = LABEL_HEIGHT[l.style] ?? 200;
  let body = base;
  if (l.style === "number") {
    const size = clamp(w / (chars * GLYPH), 90, 330);
    body = Math.max(base, size * 0.98);
  } else if (l.style === "title") {
    // wrapText() takes the fewest lines that still read big: 1 line from 138 to 72 px, 2 from 94 to 60, 3 from 64 to 44.
    const tiers = [[138, 72], [94, 60], [64, 44]];
    let lines = 3;
    let size = 44;
    for (const [i, [max, min]] of tiers.entries()) {
      const fit = Math.min(max, Math.floor(((i + 1) * w) / (chars * GLYPH)));
      if (fit >= min) {
        [lines, size] = [i + 1, fit];
        break;
      }
    }
    body = Math.max(base, lines * size * 1.06);
  } else if (l.style === "tag") {
    const size = clamp((w - 84) / (chars * GLYPH), 44, 128);
    body = Math.max(base, size * 1.04 + 14 + 68);
  } else if (l.style === "note") {
    const lines = Math.ceil((chars * 0.5 * 50) / (w - 76));
    body = Math.max(base, lines * 58 + 54);
  }
  return Math.round(body + kicker + sub);
}

/** Where keepClear() in engine.js puts a label whose box is h tall and which was asked for at y. */
export function placedY(y, h) {
  const { top, bottom } = CAPTION_BAND;
  let at = y;
  if (at + h > top - SCREEN.engineGap && at < bottom) at = at >= top ? bottom + SCREEN.engineGap : top - SCREEN.engineGap - h;
  return clamp(at, SCREEN.margin, CANVAS.h - SCREEN.margin - h);
}

// ---- what is on screen, and when ----

/** Every label of the cut with its words, its seconds on screen, and the box the engine will give it. */
export function screenLabels(shots, timing) {
  const { spans } = shotSpans(shots, timing);
  const out = [];
  shots.forEach((shot, i) => {
    const span = spans[i];
    const nextHalf = shots[i + 1] ? HALF[shots[i + 1].transition ?? "cut"] ?? 0 : 0;
    for (const l of shot.labels ?? []) {
      // makePlan() clamps the start into the shot, and the engine keeps a label until the shot ends when it would go within 0.3 s of it.
      const at = clamp(resolveAnchor(l.at, timing), span.start, span.end - 0.05);
      const dur = clamp(l.dur ?? span.end - at, 0, span.end - at);
      const lasts = at + dur < span.end - 0.3;
      const to = lasts ? at + dur : span.end + nextHalf;
      const h = labelHeight(l);
      const x = l.x ?? 90;
      const w = l.w ?? 900;
      const y = placedY(l.y ?? 300, h);
      const closing = i === shots.length - 1 && CALL_TO_ACTION.test([l.kicker, l.text, l.sub].join(" "));
      out.push({ shot: shot.id, closing, id: l.id, ref: `${shot.id}.${l.id}`, style: l.style, from: at, to, box: { x, y, w, h }, asked: { y: l.y ?? 300 }, parts: { kicker: l.kicker, text: l.text, sub: l.sub }, shown: [l.kicker, l.text, l.sub].filter(Boolean).join(" ") });
    }
  });
  return out.sort((a, b) => a.from - b.from);
}

const sec = (t) => `${t.toFixed(1)} s`;
const quote = (label) => `"${label.shown}"`;

// a. The label says what the voice says. One stray shared word in a long label is fine, half of its words is an echo.
function repeats(label, timing) {
  if (label.closing) return [];
  const spoken = timing.lines.flatMap((line) => line.words.map((w) => ({ ...w, key: stem(words(w.w).join("")) })));
  const near = spoken.filter((w) => w.e >= label.from - SCREEN.window && w.s <= label.to + SCREEN.window);
  const mine = new Map();
  for (const part of ["kicker", "text", "sub"]) for (const c of contentWords(label.parts[part])) if (!mine.has(c.stem)) mine.set(c.stem, c.word);
  const hits = [];
  for (const [key, word] of mine) {
    const said = near.find((w) => w.key === key);
    if (said) hits.push({ word, said: words(said.w).join(""), at: said.s });
  }
  if (!hits.length || hits.length / mine.size < SCREEN.share) return [];
  const list = hits.slice(0, 4).map((h) => (h.said === h.word ? `"${h.word}"` : `"${h.word}" (voice: "${h.said}")`) + ` at ${sec(h.at)}`).join(", ");
  return [
    `${label.ref} ${quote(label)} (on screen ${sec(label.from)} to ${sec(label.to)}) repeats the voice. Words it shares with what is spoken within ${SCREEN.window} s of it (${hits.length} of ${mine.size}): ${list}. ` +
      `The viewer reads the same words twice. Rewrite it to add what the voice does not say (a number from the ledger, a name, a contrast, a consequence), or delete it.`,
  ];
}

const overlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);

// b. Two labels at the same time in the same place.
function collisions(labels) {
  const out = [];
  labels.forEach((a, i) => {
    for (const b of labels.slice(i + 1)) {
      if (a.shot !== b.shot) continue; // across a cut the old shot is on its way out
      const t = overlap(a.from, a.to, b.from, b.to);
      if (t <= SCREEN.timeTolerance) continue;
      const dx = overlap(a.box.x, a.box.x + a.box.w, b.box.x, b.box.x + b.box.w);
      const dy = overlap(a.box.y, a.box.y + a.box.h, b.box.y, b.box.y + b.box.h);
      if (dx <= SCREEN.boxTolerance || dy <= SCREEN.boxTolerance) continue;
      const at = Math.max(a.from, b.from);
      out.push(
        `${a.ref} ${quote(a)} (y ${a.box.y} to ${a.box.y + a.box.h}) and ${b.ref} ${quote(b)} (y ${b.box.y} to ${b.box.y + b.box.h}) sit on each other from ${sec(at)} to ${sec(Math.min(a.to, b.to))}. ` +
          `Give them separate space (change y so the boxes do not meet), or move the start of ${b.id} to after ${a.id} is gone (${sec(a.to)}).`,
      );
    }
  });
  return out;
}

// c. A label too close to the caption. The caption is on screen while the voice speaks.
function touchesCaption(label, groups) {
  const { top, bottom } = CAPTION_BAND;
  const { y, h } = label.box;
  if (!(y < bottom + SCREEN.gap && y + h > top - SCREEN.gap)) return [];
  const live = groups.filter((g) => g.start < label.to && g.end > label.from);
  if (!live.length) return [];
  const worst = live[0];
  const room = CANVAS.h - SCREEN.margin - (bottom + SCREEN.engineGap);
  const options = [`above the caption (y ${SCREEN.margin} to ${top - SCREEN.engineGap - h})`];
  if (h <= room) options.push(`below it (y ${bottom + SCREEN.engineGap} to ${CANVAS.h - SCREEN.margin - h})`);
  const shorter = [label.parts.kicker && "kicker", label.parts.sub && "sub"].filter(Boolean);
  if (shorter.length) options.push(`shorten it by dropping its ${shorter.join(" or ")}`);
  return [
    `${label.ref} ${quote(label)} is drawn at y ${y} to ${y + h} (asked for y ${label.asked.y}, the box is about ${h} px tall; only ${room} px fit below the caption), which touches the caption band ${top} to ${bottom} where the caption "${worst.words.map((w) => w.w).join(" ")}" shows at ${sec(Math.max(worst.start, label.from))}. ` +
      `Put it ${options.join(", or ")}.`,
  ];
}

/** Reasons the screen is wrong, [] is a pass. @param {object[]} shots  shots.json's shots  @param {object} timing  timing.json */
export function screenProblems(shots, timing) {
  const labels = screenLabels(shots, timing);
  const groups = captionGroups(timing);
  return [...labels.flatMap((l) => repeats(l, timing)), ...collisions(labels), ...labels.flatMap((l) => touchesCaption(l, groups))];
}

/** The gate the direction and revise stages run. */
export function checkScreen(run, cut) {
  if (!run.exists(cut.shots)) return [];
  return screenProblems(withAccount(run.json(cut.shots).shots, runAccount(run)), run.json(`${cut.voice}/timing.json`));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const read = (file) => JSON.parse(readFileSync(file, "utf8"));
  let reasons;
  if (args[0] === "--shots") {
    reasons = screenProblems(read(args[1]).shots, read(args[args.indexOf("--timing") + 1]));
  } else {
    const [{ cut: findCut }, { openRun }] = await Promise.all([import("../run/cuts.mjs"), import("../run/store.mjs")]);
    const run = openRun(args[0]);
    reasons = checkScreen(run, findCut(run, args[1]));
  }
  console.log(reasons.length ? reasons.map((r) => `- ${r}`).join("\n") : "screen ok");
  process.exit(reasons.length ? 1 : 0);
}
