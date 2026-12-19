import assert from "node:assert/strict";
import { test } from "node:test";
import { audioPlan } from "../../scripts/scene/audio.mjs";
import { resolveAnchor, toFraction } from "../../scripts/scene/anchors.mjs";
import { captionGroups } from "../../scripts/scene/captions.mjs";
import { contrast, roles } from "../../scripts/scene/palette.mjs";
import { shapeOf } from "../../scripts/scene/media.mjs";
import { makePlan, planPoses, POSE, shotSpans } from "../../scripts/scene/timeline.mjs";
import "../../templates/engine.js";
import { fixture } from "./helpers.mjs";

const shots = fixture("shots.json").shots;
const timing = fixture("timing.json");

test("a shot runs from its first line to the next shot's first line", () => {
  const { spans, seconds } = shotSpans(shots, timing);
  assert.equal(spans[0].start, 0);
  assert.equal(spans[1].start, timing.lines.find((l) => l.id === shots[1].lines[0]).start);
  assert.equal(spans[2].start, timing.lines.find((l) => l.id === shots[2].lines[0]).start);
  assert.equal(spans.at(-1).end, seconds);
  assert.ok(seconds >= Math.max(...timing.lines.map((l) => l.end)));
});

test("every anchor becomes a number inside its shot", () => {
  const plan = makePlan({ shots, timing });
  for (const s of plan.shots) {
    const events = [...s.camera, ...s.lights, ...s.particles, ...s.labels, ...s.sfx, ...s.shake, ...s.poses, ...s.layers.map((l) => l.enter)];
    for (const e of events) {
      assert.equal(typeof e.at, "number", `${s.id} event has a numeric time`);
      assert.ok(e.at >= s.start && e.at <= s.end, `${s.id} event at ${e.at} is inside ${s.start} to ${s.end}`);
    }
  }
});

test("a word anchor lands on the word and a fraction anchor on the line", () => {
  const l1 = timing.lines[0];
  assert.equal(resolveAnchor({ line: "l1", word: 2, offset: 0.1 }, timing), l1.words[2].s + 0.1);
  assert.equal(resolveAnchor({ line: "l1", frac: 0.5 }, timing), l1.start + (l1.end - l1.start) / 2);
  assert.throws(() => resolveAnchor({ line: "l1", word: 99 }, timing), /word 99/);
  assert.throws(() => resolveAnchor({ line: "l9" }, timing), /l9/);
});

test("a translated cut keeps the same moment as a fraction of the line", () => {
  const frac = toFraction({ line: "l1", word: 4 }, timing);
  assert.equal(frac.word, undefined);
  const other = { ...timing, lines: timing.lines.map((l) => (l.id === "l1" ? { ...l, start: 1, end: 5, words: [] } : l)) };
  const at = resolveAnchor(frac, other);
  assert.ok(Math.abs(at - (1 + frac.frac * 4)) < 1e-9);
  const plan = makePlan({ shots, timing: other, source: timing });
  assert.equal(plan.shots[0].poses[0].at >= 0, true);
});

test("captions keep a number and its unit together and follow the voice", () => {
  const groups = captionGroups(timing);
  assert.ok(groups.length > timing.lines.length);
  for (const g of groups) assert.ok(g.words.length <= 4 && g.end > g.start);
  const text = groups.map((g) => g.words.map((w) => w.w).join(" "));
  assert.ok(text.some((t) => /22 lakh/.test(t)), `22 lakh stays in one group: ${text.join(" | ")}`);
});

test("a hush is silence, not a cue, and a whip brings its own whoosh", () => {
  const plan = makePlan({ shots, timing });
  const sound = audioPlan({ ...plan, shots: plan.shots.map((s, i) => (i === 0 ? { ...s, sfx: [...s.sfx, { name: "hush", at: 3, dur: 0.7 }] } : s)) });
  assert.ok(sound.hushes.some((h) => h.at === 3 && h.dur === 0.7));
  assert.ok(!sound.cues.some((c) => c.name === "hush"));
  assert.equal(audioPlan({ ...plan, shots: [{ ...plan.shots[0], start: 5, transition: "whip", sfx: [] }] }).cues[0].name, "whoosh");
});

test("palette roles are readable whatever the palette is", () => {
  for (const palette of [["#0d1028", "#f1e3c3", "#d98a3a", "#b3261e"], ["#111111", "#eeeeee"], ["#1b2a49", "#fdf6e3", "#2a9d8f", "#e76f51"]]) {
    const c = roles(palette);
    assert.ok(contrast(c.accent, c.paper) >= 4.5, "accent reads on paper");
    assert.ok(contrast(c.accentBright, c.ink) >= 5.5, "bright accent reads on ink");
    assert.ok(contrast(c.captionHot, c.ink) >= 9, "hot caption reads on ink");
  }
});

test("the cut-out reader finds the pivot where a cut-out meets the frame edge", () => {
  const w = 10;
  const h = 10;
  const alpha = new Uint8Array(w * h);
  for (let y = 4; y < 10; y++) for (let x = 3; x < 6; x++) alpha[y * w + x] = 255;
  const s = shapeOf(alpha, w, h, 100);
  assert.deepEqual(s.touch, ["bottom"]);
  assert.equal(s.pivot.y, 1000);
  assert.equal(s.empty, false);
  assert.equal(shapeOf(new Uint8Array(w * h), w, h, 1).empty, true);
});

const poseList = (ats) => ats.map((at, i) => ({ id: `p${i + 1}`, at }));
const STEP = POSE.hold + POSE.fade;

test("poses swap with a hard cut by default, so two pictures are never on screen at once", () => {
  const poses = planPoses(poseList([0, 2, 4]), { start: 0, end: 6 });
  for (const t of [1.99, 2, 2.01, 2.1, 4, 4.05]) {
    assert.deepEqual(globalThis.Factory.poseMix(poses, t).filter((v) => v > 0), [1], `one solid pose at ${t} s`);
  }
});

test("a layer that does not enter is there from the first frame, even when anchored to the first word", () => {
  const line = timing.lines[0];
  const at = (type, word) => {
    const layer = { id: "x", enter: { type, at: { line: line.id, word } } };
    const first = { ...shots[0], technique: "layers", poses: [], layers: [layer] };
    return makePlan({ shots: [first, ...shots.slice(1)], timing }).shots[0].layers[0].enter.at;
  };
  assert.ok(line.words[0].s > 0, "the voice starts after the picture");
  assert.equal(at("none", 0), 0);
  assert.equal(at("rise", 0), Math.round(line.words[0].s * 1000) / 1000, "a layer that enters keeps its beat");
  assert.ok(at("none", line.words.length - 1) > 0.6, "a layer meant to appear later still does");
});

test("poses are held, never closer than a hold", () => {
  const out = planPoses(poseList([0, 0.1, 0.2, 0.3]), { start: 0, end: 6 });
  assert.equal(out.length, 4);
  assert.equal(out[0].at, 0);
  for (let i = 1; i < out.length; i++) assert.ok(out[i].at - out[i - 1].at >= STEP - 1e-9, `pose ${i} starts ${out[i].at - out[i - 1].at} s after the one before`);
  assert.ok(6 - out.at(-1).at >= POSE.hold);
  for (const p of out) assert.equal(p.fade, POSE.fade);
});

test("poses already spaced out keep their beats", () => {
  const out = planPoses(poseList([0, 2, 4.5]), { start: 0, end: 7 });
  assert.deepEqual(out.map((p) => p.at), [0, 2, 4.5]);
});

test("the first pose shows from the start of the shot", () => {
  assert.equal(planPoses(poseList([1.5, 3]), { start: 1, end: 6 })[0].at, 1);
});

test("too many poses for the shot drop evenly spaced middle ones and keep the first and last", () => {
  const poses = poseList([0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4]);
  const out = planPoses(poses, { start: 0, end: 2.5 });
  // 2.5 s holds three poses of at least 0.7 s each.
  assert.deepEqual(out.map((p) => p.id), ["p1", "p5", "p9"]);
  for (let i = 1; i < out.length; i++) assert.ok(out[i].at - out[i - 1].at >= STEP - 1e-9);
  assert.ok(2.5 - out.at(-1).at >= POSE.hold - 1e-9);
});

test("a shot with room for two poses keeps the first and the last", () => {
  assert.deepEqual(planPoses(poseList([0, 0.2, 0.4, 0.6, 0.8]), { start: 0, end: 1.4 }).map((p) => p.id), ["p1", "p5"]);
});

test("a very short shot keeps only the last pose, the one the voice lands on", () => {
  assert.deepEqual(planPoses(poseList([0, 0.2, 0.4]), { start: 0, end: 0.6 }).map((p) => p.id), ["p3"]);
});

test("hold and dissolve can be set", () => {
  const out = planPoses(poseList([0, 0.1, 0.2, 0.3]), { start: 0, end: 10 }, { hold: 1, fade: 0.5 });
  assert.deepEqual(out.map((p) => p.at), [0, 1.5, 3, 4.5]);
  assert.ok(out.every((p) => p.fade === 0.5));
});

test("the plan carries the swap on every pose and moves the camera of a pose shot that has none", () => {
  const still = shots.map((x) => (x.technique === "stopmotion" ? { ...x, camera: [] } : x));
  const plan = makePlan({ shots: still, timing });
  const s = plan.shots.find((x) => x.technique === "stopmotion");
  assert.ok(s.poses.length >= 2 && s.poses.every((p) => p.fade === POSE.fade));
  for (let i = 1; i < s.poses.length; i++) assert.ok(s.poses[i].at - s.poses[i - 1].at >= STEP - 1e-9);
  assert.equal(s.camera.length, 1);
  assert.ok(s.camera[0].zoom > 1 && s.camera[0].at === s.start && s.camera[0].dur === s.end - s.start);
  const directed = makePlan({ shots, timing }).shots.find((x) => x.technique === "stopmotion");
  assert.equal(directed.camera.length, shots.find((x) => x.technique === "stopmotion").camera.length);
});

test("the engine dissolves a pose in over the one before and drops it once it is solid", () => {
  const poses = [{ at: 0, fade: 0.3 }, { at: 2, fade: 0.3 }, { at: 4, fade: 0.3 }];
  const mix = (t) => globalThis.Factory.poseMix(poses, t).map((v) => +v.toFixed(3));
  assert.deepEqual(mix(1), [1, 0, 0]);
  assert.deepEqual(mix(2), [1, 0, 0]);
  assert.deepEqual(mix(2.15), [1, 0.5, 0]);
  assert.deepEqual(mix(2.3), [0, 1, 0]);
  assert.deepEqual(mix(4.1), [0, 1, 0.259]);
  assert.deepEqual(mix(9), [0, 0, 1]);
});

// How far the picture travels per second, in px, measured on the corners of the plate.
function speeds(path, from, to) {
  const { view, W, H } = globalThis.Factory;
  const corners = (t) => { const v = view(path(t), 0); return [[v.x, v.y], [v.x + W * v.scale, v.y + H * v.scale]].flat(); };
  const out = [];
  for (let t = from; t < to - 1 / 30; t += 1 / 30) {
    const [a, b] = [corners(t), corners(t + 1 / 30)];
    out.push(Math.max(...a.map((v, i) => Math.abs(b[i] - v))) * 30);
  }
  return out;
}
const eases = () => (p) => p;
const moves = {
  "a push that waits for a late word": [{ at: 10, dur: 0, zoom: 1 }, { at: 12.9, dur: 1.8, zoom: 1.1, fx: 540, fy: 960 }],
  "a move that ends early": [{ at: 10, dur: 0, zoom: 1 }, { at: 10.2, dur: 1, zoom: 1.15, fx: 380, fy: 820 }],
  "a pull back": [{ at: 10, dur: 0, zoom: 1.3, fy: 1020 }, { at: 11, dur: 3, zoom: 1 }],
  "two moves": [{ at: 10, dur: 0, zoom: 1 }, { at: 10.2, dur: 2, zoom: 1.1, fx: 500, fy: 860 }, { at: 13, dur: 1.6, zoom: 1.16, fx: 380, fy: 700 }],
  "hardly any move": [{ at: 10, dur: 0, zoom: 1 }, { at: 11, dur: 2, zoom: 1.01 }],
  "no move at all": [{ at: 10, dur: 0, zoom: 1.1 }],
};
for (const [name, keys] of Object.entries(moves)) {
  test(`the camera never stalls or lurches across a shot: ${name}`, () => {
    const v = speeds(globalThis.Factory.cameraPath(keys, 10, 15, eases), 9.8, 15.2);
    assert.ok(Math.min(...v) > 5, `slowest ${Math.min(...v).toFixed(1)} px/s`);
    for (let i = 1; i < v.length; i++) assert.ok(Math.abs(v[i] - v[i - 1]) < 12, `speed jumps from ${v[i - 1].toFixed(1)} to ${v[i].toFixed(1)} px/s at frame ${i}`);
  });
}

test("a shot that fades in late in the video is already at its opening zoom", () => {
  const path = globalThis.Factory.cameraPath([{ at: 70, dur: 0, zoom: 1 }, { at: 70, dur: 4, zoom: 1.08 }], 70, 74, eases);
  assert.ok(path(69.78).zoom < 1.01, `zoom ${path(69.78).zoom}`);
  assert.ok(Math.abs(path(70.01).zoom - path(69.99).zoom) < 0.002);
  assert.ok(Math.abs(path(74.25).zoom - 1.08) < 0.001, "it arrives where the director asked");
});

test("a move is fastest inside its window, and a snap keeps its own timing", () => {
  const { cameraPath } = globalThis.Factory;
  const push = cameraPath([{ at: 0, dur: 0, zoom: 1 }, { at: 3, dur: 2, zoom: 1.3 }], 0, 8, eases);
  assert.ok(push(4.5).zoom - push(3.5).zoom > 1.8 * (push(2).zoom - push(1).zoom));
  const snap = cameraPath([{ at: 0, dur: 0, zoom: 1 }, { at: 2, dur: 0.3, zoom: 1.2 }], 0, 4, eases);
  assert.ok(snap(1.99).zoom < 1.04 && snap(2.31).zoom > 1.2);
});
