import { lineOf, mapAnchors, resolveAnchor, translateShots } from "./anchors.mjs";
import { captionGroups } from "./captions.mjs";

const W = 1080;
const H = 1920;
const TAIL = 0.9; // the last frame holds this long after the last word

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const round = (v) => Math.round(v * 1000) / 1000;
export const seedOf = (text) => [...text].reduce((h, c) => Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0, 2166136261);

/** When each shot starts and ends. The first owns the lead-in and the last owns the tail. */
export function shotSpans(shots, timing) {
  const lastWord = Math.max(...timing.lines.map((l) => l.end));
  const seconds = round(Math.max(timing.seconds, lastWord + TAIL));
  const starts = shots.map((shot, i) => (i ? round(lineOf(timing, shot.lines[0]).start) : 0));
  return { seconds, spans: shots.map((shot, i) => ({ id: shot.id, start: starts[i], end: starts[i + 1] ?? seconds })) };
}

/** Pauses in the voice longer than `min` seconds. */
export function voiceGaps(timing, seconds, min = 0.3) {
  const words = timing.lines.flatMap((l) => (l.words.length ? l.words : [{ s: l.start, e: l.end }]));
  const edges = [{ e: 0 }, ...words, { s: seconds }];
  return edges.slice(1).flatMap((next, i) => (next.s - edges[i].e >= min ? [[round(edges[i].e), round(next.s)]] : []));
}

// A stop-motion pose is shown solid for at least `hold` seconds and then swaps to the next in one frame. Poses are
// separate pictures, so a dissolve (`fade` above 0) shows two sets of hands at once and reads as a ghost.
export const POSE = { hold: 0.7, fade: 0 };

// A layer that does not enter is part of the opening picture. The first word starts a beat after the shot does, so an
// anchor on that word would leave the frame empty until then.
const OPENING = 0.6;
/** When a layer's entrance starts. */
export const enterStart = (type, at, start) => (type === "none" && at - start < OPENING ? start : at);

/**
 * Poses of one shot with the timing that makes stop motion read as deliberate: each one comes in over `fade`
 * (0 is a hard swap) and is then held for `hold`. When the shot is too short for all of them, evenly spaced middle ones are dropped,
 * the first and last always stay. `poses` is sorted by `at`; the first pose shows from the start of the shot.
 */
export function planPoses(poses, span, { hold = POSE.hold, fade = POSE.fade } = {}) {
  if (!poses.length) return [];
  const step = hold + fade;
  const room = Math.floor((span.end - span.start - hold) / step + 1e-9) + 1;
  const fit = Math.max(1, room);
  const keep = poses.length <= fit ? poses : fit === 1 ? [poses.at(-1)] : Array.from({ length: fit }, (_, i) => poses[Math.round((i * (poses.length - 1)) / (fit - 1))]);
  // Push each pose late enough to be held, then pull back the tail so the last one is held too.
  const at = keep.map((p, i) => (i ? p.at : span.start));
  for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i], at[i - 1] + step);
  at[at.length - 1] = Math.min(at.at(-1), span.end - hold);
  for (let i = at.length - 2; i >= 1; i--) at[i] = Math.min(at[i], at[i + 1] - step);
  return keep.map((p, i) => ({ ...p, at: round(at[i]), fade }));
}

const DUR = { moves: 0.6, camera: 2, lights: 0.4, particles: 2, shake: 0, sfx: 0, poses: 0 };

function event(e, { start, end }, dur) {
  const at = round(clamp(e.at ?? start, start, end - 0.05));
  return { ...e, at, dur: round(clamp(e.dur ?? dur, 0, end - at)) };
}
const inOrder = (a, b) => a.at - b.at;
const list = (shot, key, span) => (shot[key] ?? []).map((e) => event(e, span, DUR[key])).sort(inOrder);

function layerPlan(layer, shot, span, art) {
  const enter = event({ type: "none", ...layer.enter }, span, 0.9);
  return {
    id: layer.id,
    depth: clamp(layer.depth ?? 0.5, 0, 1),
    enter: { ...enter, at: enterStart(enter.type, enter.at, span.start), dur: Math.max(0.2, enter.dur) },
    moves: (layer.moves ?? []).map((m) => event(m, span, DUR.moves)).sort(inOrder),
    idle: layer.idle ?? "none",
    seed: seedOf(shot.id + layer.id),
    ...art,
  };
}

// Pose shots swap near-identical pictures, so the frame under them keeps drifting even when no camera move was directed.
const slowPush = (shot, camera, span) => (shot.technique === "stopmotion" && !camera.length ? [event({ zoom: 1.06, fx: W / 2, fy: H / 2, ease: "none" }, span, span.end - span.start)] : camera);

/**
 * Turns shots.json into the plan the browser draws: every anchor is a number and every event sits inside its shot.
 * `art` maps "<shot>.plate", "<shot>.layer.<id>" and so on to what the build found: { src, box, touch, pivot }.
 */
export function makePlan({ shots, timing, source, art = {}, colors = {}, fonts = [], title = "", lang = "en" }) {
  const own = source ? translateShots(shots, source) : shots;
  const { seconds, spans } = shotSpans(own, timing);
  const anywhere = { box: { x: 0, y: 0, w: W, h: H }, touch: [], pivot: { x: W / 2, y: H / 2 } };
  const planned = own.map((raw, i) => {
    const span = spans[i];
    const shot = mapAnchors(raw, (a) => resolveAnchor(a, timing));
    const tint = (e) => ({ ...e, color: e.color ?? colors.light ?? "#ffdc8c" });
    const onPicture = Boolean(art[`${shot.id}.plate`] || art[`${shot.id}.keyframe`]);
    return {
      id: shot.id,
      technique: shot.technique,
      start: span.start,
      end: span.end,
      seed: seedOf(shot.id),
      transition: i ? shot.transition ?? "cut" : "cut",
      images: { plate: art[`${shot.id}.plate`]?.src, keyframe: art[`${shot.id}.keyframe`]?.src },
      layers: (shot.layers ?? []).map((l) => layerPlan(l, shot, span, art[`${shot.id}.layer.${l.id}`] ?? anywhere)),
      poses: planPoses(list(shot, "poses", span), span).map((p) => ({ id: p.id, at: p.at, fade: p.fade, src: art[`${shot.id}.pose.${p.id}`]?.src })),
      camera: slowPush(shot, list(shot, "camera", span), span),
      lights: list(shot, "lights", span).map((l) => tint({ x: W / 2, y: H / 2, r: 600, to: 1, ...l })),
      particles: list(shot, "particles", span).map((p) => tint({ x: W / 2, y: H / 2, count: 40, ...p })),
      labels: (shot.labels ?? []).map((l) => ({ w: 900, x: 90, y: 300, ...event(l, span, span.end - span.start) })).sort(inOrder),
      marks: (shot.marks ?? []).map((m) => ({ x: 110, y: 420, w: 860, h: 760, paper: onPicture, ...event(m, span, 2) })),
      sfx: list(shot, "sfx", span),
      shake: list(shot, "shake", span),
    };
  });
  return {
    title, lang, seconds, fonts, sample: timing.lines.flatMap((l) => l.words.map((w) => w.w)).join(" ").slice(0, 400),
    gaps: voiceGaps(timing, seconds),
    captions: captionGroups(timing),
    shots: planned,
  };
}
