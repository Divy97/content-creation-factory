import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createRun } from '../run/store.mjs';
import critique from '../stages/critique.mjs';
import direction from '../stages/direction.mjs';
import revise from '../stages/revise.mjs';
import { MOTION, motionSheets, sheetFiles } from './screen-sheets.mjs';

// A 25 s test pattern, 270 by 480: 50 tiles at 2 per second, so one full sheet of 40 and one of 10.
function video(dir, seconds = 25) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'video.mp4');
  const res = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=size=270x480:rate=10:duration=${seconds}`, '-pix_fmt', 'yuv420p', file], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return file;
}
const size = (file) => spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], { encoding: 'utf8' }).stdout.trim().split(',').map(Number);

test('motion sheets: 2 fps tiled 10 by 4, numbered, with a time for every tile', () => {
  const root = mkdtempSync(join(tmpdir(), 'factory-motion-'));
  try {
    const out = join(root, 'motion');
    const spans = [{ id: 's01', start: 0, end: 12 }, { id: 's02', start: 12, end: 25 }];
    const made = motionSheets({ video: video(root), dir: out, spans });
    assert.deepEqual(made.sheets.map((f) => f.split('/').pop()), ['motion-1.jpg', 'motion-2.jpg']);
    assert.equal(made.times.length, 50);
    assert.equal(made.times[0], 0);
    assert.equal(made.times[1], 0.5);
    assert.equal(made.times.at(-1), 24.5);
    // 10 tiles of about 216 px across, 4 padding between them and round the edge
    const [w, h] = size(made.sheets[0]);
    assert.equal(w, MOTION.cols * MOTION.tileWidth + (MOTION.cols + 1) * MOTION.padding);
    assert.ok(h > 4 * 380 && h < 4 * 400, `sheet is ${h} px high`);
    // the map lists every tile, row by row, with its shot
    const text = readFileSync(made.map, 'utf8');
    assert.match(text, /motion-1\.jpg \(frames 1 to 40\)/);
    assert.match(text, /motion-2\.jpg \(frames 41 to 50\)/);
    assert.match(text, /row 1: 0\.0 s s01 \| 0\.5 s s01 \| 1\.0 s s01/);
    assert.match(text, /row 4: 15\.0 s s02/);
    assert.match(text, /24\.5 s s02/);
    assert.equal((text.match(/\d+\.\d s s0\d/g) ?? []).length, 50);
    assert.match(text, /Shots: s01 0\.0 to 12\.0 s, s02 12\.0 to 25\.0 s/);
    // a second call replaces the sheets, it does not pile up
    const again = motionSheets({ video: join(root, 'video.mp4'), dir: out });
    assert.equal(sheetFiles(out).length, again.sheets.length);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a short video gives one partly filled sheet', () => {
  const root = mkdtempSync(join(tmpdir(), 'factory-motion-'));
  try {
    const made = motionSheets({ video: video(root, 6), dir: join(root, 'm') });
    assert.equal(made.sheets.length, 1);
    assert.equal(made.times.length, 12);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// The stages hand the critics the sheets and the time map, and the director the screen check.
function stageRun() {
  const dir = mkdtempSync(join(tmpdir(), 'factory-motion-run-'));
  const run = createRun(dir, { lang: 'en', fixes: [], langs: [] });
  mkdirSync(join(dir, 'cuts/draft'), { recursive: true });
  video(join(dir, 'cuts/draft'));
  writeFileSync(join(dir, 'cuts/draft/build.json'), JSON.stringify({ seconds: 25, shots: [{ id: 's01', start: 0, end: 12 }, { id: 's02', start: 12, end: 25 }] }));
  return { dir, run };
}
const draft = { id: 'draft', lang: 'en', script: 'script.json', voice: 'cuts/en-voice', dir: 'cuts/draft', shots: 'cuts/draft/shots.json' };

test('both critics get the sheets and the time map, and the eyes critic is told what to look for', () => {
  const { dir, run } = stageRun();
  try {
    const tasks = critique(draft).tasks(run);
    assert.equal(tasks.length, 2);
    for (const t of tasks) {
      assert.match(t.brief, /cuts\/draft\/motion\/motion-1\.jpg/);
      assert.match(t.brief, /cuts\/draft\/motion\/motion-2\.jpg/);
      assert.match(t.brief, /cuts\/draft\/motion\/motion\.txt/);
    }
    const eyes = tasks.find((t) => t.id === 'eyes').brief;
    for (const topic of [/doubled or overlapping/i, /jitter/i, /repeats the caption/i, /collides with the caption/i, /half-drawn/i, /black frame/i, /clean end card/i]) assert.match(eyes, topic);
    assert.ok(existsSync(join(dir, 'cuts/draft/motion/motion.txt')));
    // building the tasks again reuses the sheets
    const before = readFileSync(join(dir, 'cuts/draft/motion/motion-1.jpg'));
    critique(draft).tasks(run);
    assert.deepEqual(readFileSync(join(dir, 'cuts/draft/motion/motion-1.jpg')), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a re-rendered draft gets new sheets', () => {
  const { dir, run } = stageRun();
  try {
    critique(draft).tasks(run);
    const first = readFileSync(join(dir, 'cuts/draft/motion/motion.txt'), 'utf8');
    video(join(dir, 'cuts/draft'), 8);
    critique(draft).tasks(run);
    assert.notEqual(readFileSync(join(dir, 'cuts/draft/motion/motion.txt'), 'utf8'), first);
    assert.equal(sheetFiles(join(dir, 'cuts/draft/motion')).length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the director and the reviser are told to run the screen check and what a label may say', () => {
  const { dir, run } = stageRun();
  try {
    const cut = { ...draft, id: 'final', dir: 'cuts/final', shots: 'cuts/final/shots.json' };
    for (const brief of [direction(draft).tasks(run)[0].brief, revise(cut).tasks(run)[0].brief]) {
      assert.match(brief, /gates\/screen\.mjs/);
      assert.match(brief, /screen ok/);
    }
    const director = direction(draft).tasks(run)[0].brief;
    assert.match(director, /Labels add, they never echo/);
    assert.match(director, /never sits in or overlaps the caption band/);
    assert.match(director, /appears fully in one move/);
    assert.match(director, /clean end card/);
    assert.match(director, /never ends on black/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
