import assert from "node:assert/strict";
import { test } from "node:test";
import { audioPlan } from "../../scripts/scene/audio.mjs";
import { resolveAnchor, toFraction } from "../../scripts/scene/anchors.mjs";
import { captionGroups } from "../../scripts/scene/captions.mjs";
import { contrast, roles } from "../../scripts/scene/palette.mjs";
import { shapeOf } from "../../scripts/scene/media.mjs";
import { makePlan, shotSpans } from "../../scripts/scene/timeline.mjs";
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
