import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createRun } from '../run/store.mjs';
import { checkScreen, contentWords, labelHeight, placedY, screenLabels, screenProblems, stem } from './screen.mjs';

const fixture = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8'));
const c17 = () => ({ shots: fixture('c17-shots.json').shots, timing: fixture('c17-timing.json') });
const problems = () => screenProblems(c17().shots, c17().timing);
const about = (reasons, ref) => reasons.filter((r) => r.startsWith(`${ref} `));

// The real C17 cut: shots.json of the final cut and the voice timing, trimmed to what the gate reads.
test('C17: "More say?" is reported as repeating what the caption and the voice say', () => {
  const [r] = about(problems(), 's03.say');
  assert.ok(r, 'no reason for s03.say');
  assert.match(r, /"More say\?"/);
  assert.match(r, /repeats the voice/);
  assert.match(r, /"more" at 12\.7 s/);
  assert.match(r, /Rewrite it to add/);
});

test('C17: "Faster growers lose" is matched to "faster growing states lose out" through stemming', () => {
  const [r] = about(problems(), 's07.lose');
  assert.ok(r);
  for (const w of ['"faster"', '"growers" (voice: "growing")', '"lose"']) assert.ok(r.includes(w), `${w} missing in: ${r}`);
});

test('C17: RAJYA SABHA 177-65 is reported on the caption "sixty five."', () => {
  const [r] = about(problems(), 's01.score');
  assert.ok(r);
  assert.match(r, /touches the caption band 1380 to 1500/);
  assert.match(r, /"sixty five\."/);
  assert.match(r, /y 1502 to 1850/);
  assert.match(r, /Put it above the caption/);
});

test('C17: a label that adds a number to a place name is not a repeat', () => {
  const reasons = problems();
  assert.equal(reasons.some((r) => /^s01\.score .*repeats the voice/.test(r)), false);
});

test('C17: labels on different shots that fade across a cut are not a collision', () => {
  assert.equal(problems().some((r) => /sit on each other/.test(r)), false);
});

test('stems meet: growers, growing, grow; faster, fast; states, state', () => {
  assert.equal(stem('growers'), stem('growing'));
  assert.equal(stem('growing'), stem('grow'));
  assert.equal(stem('faster'), stem('fast'));
  assert.equal(stem('states'), stem('state'));
  assert.notEqual(stem('census'), stem('seat'));
});

test('content words drop stopwords and words under four letters', () => {
  assert.deepEqual(contentWords('More say? With this, the *vote* is in').map((c) => c.word), ['more', 'vote']);
});

// --- synthetic cuts ---
const timing = {
  seconds: 12,
  lines: [
    { id: 'l1', start: 0.2, end: 6, words: ['Bihar', 'sends', 'one', 'member', 'for', 'every', 'twenty', 'six', 'lakh', 'people.'].map((w, i) => ({ w, s: 0.2 + i * 0.5, e: 0.6 + i * 0.5 })) },
    { id: 'l2', start: 6.5, end: 11, words: ['Kerala', 'sends', 'one', 'for', 'sixteen', 'lakh.'].map((w, i) => ({ w, s: 6.5 + i * 0.7, e: 7 + i * 0.7 })) },
  ],
};
const label = (over) => ({ id: 'a', style: 'tag', text: 'Delhi', x: 90, y: 300, w: 420, at: { line: 'l1', word: 0 }, dur: 2, ...over });
const shot = (over = {}) => ({ id: 's01', lines: ['l1'], technique: 'data', labels: [label()], ...over });
const two = (s1, s2 = { id: 's02', lines: ['l2'], technique: 'data', labels: [] }) => [s1, s2];

test('a label that names something new passes', () => {
  assert.deepEqual(screenProblems(two(shot()), timing), []);
});

test('a label that restates the words around it fails and names the words', () => {
  const [r] = screenProblems(two(shot({ labels: [label({ text: 'Bihar members', at: { line: 'l1', word: 3 } })] })), timing);
  assert.match(r, /s01\.a "Bihar members"/);
  assert.match(r, /"bihar" at 0\.2 s/);
  assert.match(r, /"members" \(voice: "member"\) at 1\.7 s/);
});

test('spoken words further than 1.5 s from the label do not count', () => {
  const far = label({ text: 'Bihar', at: { line: 'l2', word: 4 }, dur: 1 });
  const reasons = screenProblems(two(shot({ labels: [] }), { id: 's02', lines: ['l2'], technique: 'data', labels: [far] }), timing);
  assert.deepEqual(reasons, []);
});

test('two labels that overlap in time and space fail; apart in space or in time they pass', () => {
  const a = label({ id: 'a', text: 'Delhi', y: 300 });
  const overlap = label({ id: 'b', text: 'Patna', y: 340, x: 150, at: { line: 'l1', word: 1 } });
  assert.match(screenProblems(two(shot({ labels: [a, overlap] })), timing).join('\n'), /s01\.a "Delhi".*s01\.b "Patna".*sit on each other/);
  const apart = { ...overlap, y: 1000 };
  assert.deepEqual(screenProblems(two(shot({ labels: [a, apart] })), timing), []);
  const later = { ...overlap, at: { line: 'l1', word: 6 } };
  assert.deepEqual(screenProblems(two(shot({ labels: [{ ...a, dur: 1 }, later] })), timing), []);
});

test('a short label low on the screen sits clear of the caption, a tall one is pushed onto it', () => {
  const low = label({ style: 'note', text: 'Patna', y: 1560 });
  assert.deepEqual(screenProblems(two(shot({ labels: [low] })), timing), []);
  const tall = label({ style: 'number', kicker: 'ZONE', text: '26', sub: 'units', w: 800, x: 140, y: 1540, at: { line: 'l1', word: 2 } });
  const [r] = screenProblems(two(shot({ labels: [tall] })), timing);
  assert.match(r, /touches the caption band/);
  assert.match(r, /above the caption \(y 70 to \d+\)/);
});

test('the engine placement: above or below the band, then clamped into the canvas', () => {
  assert.equal(placedY(300, 200), 300);
  assert.equal(placedY(1300, 200), 1380 - 16 - 200); // touches the band from above: pushed above it
  assert.equal(placedY(1450, 100), 1516); // inside the band: pushed under it
  assert.equal(placedY(1800, 400), 1920 - 70 - 400); // clamped to the bottom margin
});

test('label height follows the style table and adds the kicker and the sub', () => {
  assert.equal(labelHeight({ style: 'title', text: 'Short', w: 900 }), 200);
  assert.equal(labelHeight({ style: 'title', text: 'Short', w: 900, sub: 'x' }), 260);
  assert.equal(labelHeight({ style: 'number', text: '26', w: 800, kicker: 'ZONE', sub: 'units' }), 431); // 330 px of figures, 48 of kicker, 60 of sub
});

test('the closing call to action may say what the voice says, the same words earlier in the film may not', () => {
  const said = (id, start, text) => ({ id, start, end: start + 3, words: text.split(' ').map((w, i) => ({ w, s: start + i * 0.5, e: start + i * 0.5 + 0.4 })) });
  const t = { seconds: 12, lines: [said('l1', 0.2, 'Follow for more explainers.'), said('l2', 6.5, 'Follow for more explainers.')] };
  const cta = (at) => label({ id: 'cta', style: 'title', text: 'Follow for more', y: 200, w: 900, at });
  const last = { id: 's02', lines: ['l2'], technique: 'layers', labels: [cta({ line: 'l2', word: 0 })] };
  assert.deepEqual(screenProblems(two(shot({ labels: [] }), last), t), []);
  const early = shot({ labels: [cta({ line: 'l1', word: 0 })] });
  assert.match(screenProblems(two(early, { ...last, labels: [] }), t).join('\n'), /s01\.cta "Follow for more".*repeats the voice/);
});

test('screenLabels keeps a label to its shot and past the cut when it runs to the end', () => {
  const [l] = screenLabels(two(shot({ labels: [label({ at: { line: 'l1', word: 0 }, dur: 30 })] }), { id: 's02', lines: ['l2'], technique: 'data', labels: [], transition: 'fade' }), timing);
  assert.equal(l.from, 0.2);
  assert.equal(l.to, 6.5 + 0.22);
});

test('the stage gate reads the cut from the run folder, and the command line says the same', () => {
  const dir = mkdtempSync(join(tmpdir(), 'factory-screen-'));
  try {
    const run = createRun(dir, { lang: 'en', fixes: [], langs: [] });
    mkdirSync(join(dir, 'cuts/final'), { recursive: true });
    mkdirSync(join(dir, 'cuts/en-voice'), { recursive: true });
    cpSync(new URL('./fixtures/c17-shots.json', import.meta.url), join(dir, 'cuts/final/shots.json'));
    cpSync(new URL('./fixtures/c17-timing.json', import.meta.url), join(dir, 'cuts/en-voice/timing.json'));
    const cut = { id: 'final', lang: 'en', voice: 'cuts/en-voice', dir: 'cuts/final', shots: 'cuts/final/shots.json' };
    const reasons = checkScreen(run, cut);
    assert.ok(reasons.some((r) => r.startsWith('s03.say ')));
    const cli = spawnSync(process.execPath, [fileURLToPath(new URL('./screen.mjs', import.meta.url)), dir, 'final'], { encoding: 'utf8' });
    assert.equal(cli.status, 1);
    assert.match(cli.stdout, /^- s01\.passed /m);
    assert.match(cli.stdout, /s03\.say "More say\?"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
