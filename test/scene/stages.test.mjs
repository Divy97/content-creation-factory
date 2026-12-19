import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, statSync } from "node:fs";
import { before, test } from "node:test";
import { cut } from "../../scripts/run/cuts.mjs";
import { next } from "../../scripts/run/runner.mjs";
import { hashInputs } from "../../scripts/run/store.mjs";
import { directionProblems } from "../../scripts/scene/directing.mjs";
import { probe } from "../../scripts/scene/media.mjs";
import { fixture, hyperframesReady, miniRun, MINI_SCRIPT, MINI_SHOTS, timingFor } from "./helpers.mjs";

let ready = false;
before(async () => {
  ready = await hyperframesReady();
});

const stagesOf = (ids, only) => (run) =>
  ids
    .filter((id) => !only || only.includes(id))
    .map((id) => {
      const [module, cutId] = id.split(":");
      return { id, load: async () => (await import(`../../scripts/stages/${module}.mjs`)).default(cut(run, cutId ?? "draft")) };
    });
const go = (run, ids, only) => next(run.dir, { log: () => {}, stagesFor: stagesOf(ids, only) });

test("build writes one HyperFrames project and the shot boundaries match shots.json", async (t) => {
  if (!ready) return t.skip("hyperframes is not available offline here");
  const run = await miniRun();
  const out = await go(run, ["build:draft"]);
  assert.equal(out.status, "done", JSON.stringify(out));
  const info = run.json("cuts/draft/build.json");
  const timing = run.json("cuts/en-voice/timing.json");
  assert.deepEqual(info.shots.map((s) => s.id), ["s01", "s02"]);
  assert.equal(info.shots[0].start, 0);
  assert.equal(info.shots[1].start, timing.lines[1].start);
  assert.equal(info.shots[1].end, info.seconds);
  assert.ok(Math.abs(info.loudness.lufs + 14) < 1.5, `mix is ${info.loudness.lufs} LUFS`);
  for (const f of ["index.html", "engine.js", "scene.css", "gsap.min.js", "assets/mix.wav"]) assert.ok(existsSync(run.path(`cuts/draft/project/${f}`)), f);
  const html = readFileSync(run.path("cuts/draft/project/index.html"), "utf8");
  assert.match(html, /data-composition-id="main"/);
  assert.ok(!/\{\{\w+\}\}/.test(html), "every slot is filled");
});

test("build stops on a missing picture and names it", async () => {
  const run = await miniRun({ withArt: false });
  const out = await go(run, ["build:draft"]);
  assert.equal(out.status, "failed");
  assert.match(out.errors.join("\n"), /s01\.plate: no image/);
});

test("build stops on a shot that the contract rejects", async () => {
  const bad = structuredClone(MINI_SHOTS);
  bad.shots[0].layers = [];
  const run = await miniRun({ shots: bad });
  const out = await go(run, ["build:draft"]);
  assert.equal(out.status, "failed");
  assert.match(out.errors.join("\n"), /needs 1 to 4 layers/);
});

test("render makes a 1080 by 1920 video with sound, a contact sheet and one frame per shot", async (t) => {
  if (!ready) return t.skip("hyperframes is not available offline here");
  const run = await miniRun();
  const out = await go(run, ["build:draft", "render:draft"]);
  assert.equal(out.status, "done", JSON.stringify(out));
  const info = await probe(run.path("cuts/draft/video.mp4"));
  assert.equal(info.width, 1080);
  assert.equal(info.height, 1920);
  assert.ok(info.audio);
  assert.ok(Math.abs(info.seconds - run.json("cuts/draft/build.json").seconds) < 0.6);
  assert.ok(statSync(run.path("cuts/draft/sheet.jpg")).size > 5000);
  for (const id of ["s01", "s02"]) assert.ok(existsSync(run.path(`cuts/draft/frames/${id}.jpg`)));
  // A rerun finds every output and does nothing.
  const logs = [];
  await next(run.dir, { log: (s) => logs.push(s), stagesFor: stagesOf(["build:draft", "render:draft"]) });
  assert.deepEqual(logs, ["skip build:draft", "skip render:draft"]);
});

test("a language cut builds from the base shots and its own voice timing", async (t) => {
  if (!ready) return t.skip("hyperframes is not available offline here");
  const run = await miniRun();
  run.state.langs.push("hi");
  run.save();
  run.write("cuts/final/shots.json", MINI_SHOTS);
  run.write("cuts/final/assets.json", run.json("cuts/draft/assets.json"));
  const hi = { ...MINI_SCRIPT, title: "Mini hi", lines: MINI_SCRIPT.lines.map((l) => ({ ...l, text: `${l.text} ${l.text}` })) };
  run.write("cuts/hi/script.json", hi);
  const timing = timingFor(hi, [0.3, 7.4]);
  run.write("cuts/hi-voice/timing.json", timing);
  (await import("./helpers.mjs")).voiceFor(timing, run.path("cuts/hi-voice/vo.wav"));
  const out = await go(run, ["build:hi"]);
  assert.equal(out.status, "done", JSON.stringify(out));
  const info = run.json("cuts/hi/build.json");
  assert.equal(info.shots[1].start, timing.lines[1].start);
});

test("the direction gate passes the rotli fixture and names every kind of flat shot", () => {
  const ctx = { script: fixture("script.json"), timing: fixture("timing.json") };
  assert.deepEqual(directionProblems(fixture("shots.json"), ctx), []);

  const flat = structuredClone(fixture("shots.json"));
  const s = flat.shots[1];
  s.camera = [];
  s.sfx = [{ name: "boing", at: s.sfx[0].at }];
  s.direction.light = "";
  s.layers[0].enter = { type: "none", at: { line: "l2", frac: 0 }, dur: 0.5 };
  s.layers[0].moves = [];
  s.layers[0].idle = "none";
  flat.shots[0].sfx = flat.shots[0].sfx.filter((e) => e.name !== "hush");
  flat.shots[2].sfx = flat.shots[2].sfx.filter((e) => e.name !== "hush");
  flat.shots[1].sfx = flat.shots[1].sfx.filter((e) => e.name !== "hush").concat(s.sfx);
  const text = directionProblems(flat, ctx).join("\n");
  for (const want of [/no camera move/, /unknown sound "boing"/, /direction\.light is empty/, /still cut-out/]) assert.match(text, want);
});

test("the direction gate wants a hush, a mix of techniques, and facts behind every number", () => {
  const ctx = { script: MINI_SCRIPT, timing: timingFor(MINI_SCRIPT, [0.3, 4.6]), ledger: { facts: [{ id: "F1" }] } };
  assert.deepEqual(directionProblems(MINI_SHOTS, ctx), []);
  const dull = structuredClone(MINI_SHOTS);
  dull.shots[1].sfx = [{ name: "stamp", at: dull.shots[1].sfx[0].at }];
  dull.shots[0].labels[0].factIds = [];
  const text = directionProblems(dull, ctx).join("\n");
  assert.match(text, /no shot uses the sfx "hush"/);
  assert.match(text, /number "22 lakh" has no factIds/);
});

// A host agent that answers the three agent stages from canned files.
test("direction, critique and revise gate their files and merge the two critics", async () => {
  const run = await miniRun();
  run.write("cuts/draft/sheet.jpg", "x");
  run.write("cuts/draft/frames/s01.jpg", "x");
  // The critics also get motion sheets cut from the draft video, so the video has to be a real one.
  const made = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=270x480:rate=10:duration=3", "-pix_fmt", "yuv420p", run.path("cuts/draft/video.mp4")], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  const ids = ["direction", "critique", "revise"];
  const stages = stagesOf(ids.map((i) => (i === "revise" ? "revise:final" : i)));

  const asked = await next(run.dir, { log: () => {}, stagesFor: (r) => stages(r).slice(0, 1) });
  assert.equal(asked.status, "done", "direction is done because the draft shots exist");

  const first = await next(run.dir, { log: () => {}, stagesFor: (r) => stages(r).slice(1, 2) });
  assert.equal(first.status, "tasks");
  assert.deepEqual(first.tasks.map((t) => t.id), ["eyes", "ears"]);
  assert.equal(first.parallel, true);
  const eyes = readFileSync(first.tasks[0].prompt, "utf8");
  assert.ok(eyes.includes(run.path("cuts/draft/sheet.jpg")) && eyes.includes(run.path("critique/eyes.json")), "the brief carries absolute paths");
  assert.ok(!/\{\{\w+\}\}/.test(eyes));
  assert.ok(eyes.includes(run.path("cuts/draft/motion/motion-1.jpg")) && eyes.includes(run.path("cuts/draft/motion/motion.txt")), "the picture critic gets the motion sheets and the time map");
  const ears = readFileSync(first.tasks[1].prompt, "utf8");
  assert.ok(!ears.includes("sheet.jpg") && !ears.includes(run.path("cuts/draft/frames")), "the sound critic gets no stills");
  assert.ok(ears.includes(run.path("cuts/draft/motion/motion-1.jpg")) && ears.includes(run.path("cuts/draft/motion/motion.txt")), "both critics get the motion sheets and the time map");

  const note = (shot) => ({ shot, problem: "The frame reads as a slide.", change: "Add a camera push to 1.3 and a glow at the word." });
  run.write("critique/eyes.json", { notes: [note("s01"), note("s02")] });
  run.write("critique/ears.json", { notes: [note("s02"), note("s01"), note("s01")] });
  const thin = await next(run.dir, { log: () => {}, stagesFor: (r) => stages(r).slice(1, 2) });
  assert.equal(thin.status, "tasks", "two eyes notes are too few, so the task is issued again");
  assert.match(readFileSync(thin.tasks[0].prompt, "utf8"), /at least 3 notes/);

  run.write("critique/eyes.json", { notes: [note("s01"), note("s02"), note("s01")] });
  run.write("critique/ears.json", { notes: [note("s02"), note("s01"), note("s01")] });
  const done = await next(run.dir, { log: () => {}, stagesFor: (r) => stages(r).slice(1, 2) });
  assert.equal(done.status, "done", JSON.stringify(done));
  const merged = run.json("critique.json").notes;
  assert.equal(merged.length, 6);
  assert.deepEqual([...new Set(merged.map((n) => n.by))], ["eyes", "ears"]);
  assert.match(readFileSync(run.path("critique.md"), "utf8"), /s01 \(eyes\)/);

  const rev = await next(run.dir, { log: () => {}, stagesFor: (r) => stages(r).slice(2) });
  assert.equal(rev.status, "tasks");
  run.write("cuts/final/shots.json", MINI_SHOTS);
  const unchanged = await next(run.dir, { log: () => {}, stagesFor: (r) => stages(r).slice(2) });
  assert.equal(unchanged.status, "tasks", "a revision that changes nothing is refused");
  assert.match(readFileSync(unchanged.tasks[0].prompt, "utf8"), /unchanged, but the critic said/);
});

test("the direction gate refuses a shot that opens on an empty background", () => {
  const timing = timingFor(MINI_SCRIPT, [0.3, 4.6]);
  const check = (edit) => {
    const data = structuredClone(MINI_SHOTS);
    edit(data.shots);
    return directionProblems(data, { script: MINI_SCRIPT, timing }).filter((r) => /empty background/.test(r)).join();
  };
  assert.equal(check(() => {}), "");
  assert.match(check(([hook]) => (hook.layers[0].enter = { type: "rise", at: { line: "l1", word: 0 }, dur: 0.8 })), /^s01: opens on an empty background/);
  const late = check(([, data]) => {
    data.labels = [{ ...data.labels[0], at: { line: "l2", word: 7 } }];
    data.marks[0].at = { line: "l2", word: 7 };
  });
  assert.match(late, /^s02: opens on an empty background/);
});

test("a picture made again under the same name makes the build stale", async () => {
  const run = await miniRun();
  const inputs = async () => {
    const stage = (await import("../../scripts/stages/build.mjs")).default(cut(run, "draft"));
    return hashInputs(run, stage);
  };
  const before = await inputs();
  assert.equal(await inputs(), before, "nothing changed, nothing is stale");
  copyFileSync(run.path("cuts/draft/assets/s02.plate.png"), run.path("cuts/draft/assets/s01.plate.png"));
  assert.notEqual(await inputs(), before);
});
