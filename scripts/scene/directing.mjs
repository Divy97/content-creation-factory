import { shots as validateShots } from "../run/validate.mjs";
import { SFX_NAMES } from "../audio/sfx.mjs";
import { resolveAnchor } from "./anchors.mjs";
import { enterStart, shotSpans } from "./timeline.mjs";

const LONGEST = 12; // seconds, whatever happens in it
const BEAT = 2.5; // something must change at least this often
const SHORTEST = 1.2;
const EMPTY = 0.6; // seconds a shot may open on bare background
const EMPTY_HOOK = 0.1; // the first frame is what stops the scroll
const RUN = 3; // the most shots in a row that may share a technique

/** Seconds from the start of a shot until something other than the background is on screen. Poses fill the frame at once. */
function emptyFor(shot, span, timing) {
  if (shot.technique === "stopmotion") return 0;
  const at = (e) => (e?.at ? Math.max(span.start, resolveAnchor(e.at, timing)) : span.start);
  const layers = (shot.layers ?? []).map(({ enter }) => {
    const type = enter?.type ?? "none";
    // An entrance is seen about halfway through: before that it is off screen, tiny or transparent.
    return enterStart(type, at(enter), span.start) + (type === "none" ? 0 : (enter.dur ?? 0.9) / 2);
  });
  const drawn = [...(shot.marks ?? []), ...(shot.labels ?? [])].map(at);
  return Math.min(...layers, ...drawn) - span.start;
}

/**
 * What makes a shot list a direction and not a slideshow. Returns reasons, [] is a pass.
 * @param {object} data shots.json
 * @param {{ script: object, timing: object, ledger?: object }} ctx
 */
export function directionProblems(data, { script, timing, ledger }) {
  const base = validateShots(data, script, timing);
  if (base.length) return base;
  const out = [];
  const shots = data.shots;
  const facts = ledger ? new Set(ledger.facts.map((f) => f.id)) : null;
  const { spans } = shotSpans(shots, timing);

  shots.forEach((s, i) => {
    const long = spans[i].end - spans[i].start;
    if (long > LONGEST) out.push(`${s.id}: stays on screen for ${long.toFixed(1)} s, split it at a line so the picture changes (limit ${LONGEST} s)`);
    const empty = emptyFor(s, spans[i], timing);
    if (empty > (i ? EMPTY : EMPTY_HOOK)) out.push(`${s.id}: opens on an empty background for ${empty.toFixed(1)} s. Give its main layer enter type "none" so it is there from the first frame, or start its first mark or label at word 0 of its first line`);
    const events = ["camera", "lights", "particles", "labels", "marks", "poses", "shake"].reduce((n, k) => n + (s[k] ?? []).length, 0) + (s.layers ?? []).reduce((n, l) => n + (l.moves ?? []).length + (l.enter?.type && l.enter.type !== "none" ? 1 : 0), 0);
    if (events < long / BEAT) out.push(`${s.id}: ${events} changes in ${long.toFixed(1)} s is too still, something must move or change about every ${BEAT} s`);
    if (long < SHORTEST && i < shots.length - 1) out.push(`${s.id}: lasts only ${long.toFixed(1)} s, merge it with a neighbour (at least ${SHORTEST} s)`);
    for (const k of ["movement", "light", "camera", "sound"]) {
      if ((s.direction?.[k] ?? "").trim().length < 12) out.push(`${s.id}: direction.${k} is empty or too thin, say what actually happens`);
    }
    if (!(s.camera ?? []).length) out.push(`${s.id}: has no camera move, so the frame is dead`);
    if (!(s.sfx ?? []).length) out.push(`${s.id}: has no sound, give each big move a sfx`);
    for (const e of s.sfx ?? []) if (!SFX_NAMES.includes(e.name)) out.push(`${s.id}: unknown sound "${e.name}", use one of ${SFX_NAMES.join(", ")}`);
    if (s.technique === "layers") {
      const quiet = (s.layers ?? []).filter((l) => (l.enter?.type ?? "none") === "none" && !(l.moves ?? []).length && (l.idle ?? "none") === "none");
      for (const l of quiet) out.push(`${s.id}.${l.id}: neither enters, moves, nor idles, so it is a still cut-out`);
    }
    const shown = (s.labels ?? []).length + (s.marks ?? []).length;
    if (shown > 2) out.push(`${s.id}: shows ${shown} labels and marks at once, keep it to 2`);
    for (const l of s.labels ?? []) {
      if (/\d/.test(l.text) && !(l.factIds ?? []).length) out.push(`${s.id}.${l.id}: the number "${l.text}" has no factIds`);
      for (const f of l.factIds ?? []) if (facts && !facts.has(f)) out.push(`${s.id}.${l.id}: unknown fact id ${f}`);
    }
    for (const m of s.marks ?? []) {
      if (!Array.isArray(m.items) || m.items.length < 2) out.push(`${s.id}.${m.id}: a mark needs at least 2 items`);
      for (const it of m.items ?? []) if (!(it.factIds ?? []).length) out.push(`${s.id}.${m.id}: item "${it.name}" has no factIds`);
    }
  });

  if (shots.length >= 4 && new Set(shots.map((s) => s.technique)).size < 2) out.push("every shot uses one technique, mix layers, stopmotion and data");
  for (let i = 0; i + RUN < shots.length; i++) {
    if (shots.slice(i, i + RUN + 1).every((s) => s.technique === shots[i].technique)) {
      out.push(`${shots[i].id} to ${shots[i + RUN].id}: ${RUN + 1} shots in a row use ${shots[i].technique}, change the technique`);
      break;
    }
  }
  const hushes = shots.flatMap((s) => (s.sfx ?? []).filter((e) => e.name === "hush"));
  if (!hushes.length) out.push('no shot uses the sfx "hush", add one moment of silence where the line lands hardest');
  if (hushes.length > 2) out.push(`${hushes.length} hushes, silence only works once or twice`);
  return out;
}
