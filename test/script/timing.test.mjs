import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alignScript, similarity, weightedWords } from '../../scripts/voice/timing.mjs';

const line = (text, start, end) => ({ text, start, end });
const heard = (words, step = 0.3, from = 0) => words.map((text, i) => ({ text, start: from + i * step, end: from + (i + 1) * step }));

test('words the recogniser heard take its times', () => {
  const [a] = alignScript({ lines: [line('The south grew slowly.', 0, 1.2)], heard: heard(['the', 'south', 'grew', 'slowly']) });
  assert.equal(a.match, 1);
  assert.deepEqual(a.words.map((w) => w.w), ['The', 'south', 'grew', 'slowly.']);
  assert.ok(Math.abs(a.words[2].s - 0.6) < 0.001);
  assert.ok(Math.abs(a.words[3].e - 1.2) < 0.001);
});

test('digits heard match number words in the script', () => {
  const [a] = alignScript({ lines: [line('It has five hundred forty three seats.', 0, 2)], heard: heard(['It', 'has', '543', 'seats'], 0.5) });
  assert.equal(a.match, 1);
  assert.equal(a.words.length, 7);
  assert.ok(a.words[2].s >= 1 - 1e-6 && a.words[5].e <= 1.5 + 1e-6, 'the three number words share the time of "543"');
});

test('a split magnitude still matches', () => {
  const [a] = alignScript({ lines: [line('About ten lakh people.', 0, 2)], heard: heard(['About', '10', 'lakh', 'people'], 0.5) });
  assert.equal(a.match, 1);
});

test('a dropped word lowers the match and every word still gets a time inside the line', () => {
  const [a] = alignScript({ lines: [line('The south grew slowly.', 0, 1.2)], heard: heard(['the', 'grew', 'slowly'], 0.4) });
  assert.ok(a.match < 1 && a.match >= 0.7);
  assert.equal(a.words.length, 4);
  for (const w of a.words) assert.ok(w.s >= 0 && w.e <= 1.2 + 1e-6 && w.e >= w.s);
});

test('word times never go backwards, across words and lines', () => {
  const lines = [line('One two three.', 0, 1), line('Four five six seven.', 1.5, 3)];
  const out = alignScript({ lines, heard: heard(['one', 'three', 'four', 'six', 'seven'], 0.5) });
  const all = out.flatMap((o) => o.words);
  all.forEach((w, i) => { if (i) assert.ok(w.s >= all[i - 1].s - 1e-9); });
});

test('a recogniser that runs late does not squeeze the last words of a line', () => {
  const text = 'It will not give you more say.';
  const late = [['it', 0, 0.3], ['will', 0.3, 0.7], ['not', 0.7, 1.1], ['give', 1.1, 1.5], ['you', 1.5, 1.8], ['more', 1.8, 2.2], ['say', 2.2, 2.5]].map(([t, start, end]) => ({ text: t, start, end }));
  const [a] = alignScript({ lines: [line(text, 0, 1.8)], heard: late });
  for (const w of a.words) assert.ok(w.e - w.s >= 0.08, `"${w.w}" has ${(w.e - w.s).toFixed(3)} s`);
  a.words.forEach((w, i) => { if (i) assert.ok(w.s >= a.words[i - 1].s); });
  assert.equal(a.words.at(-1).e, 1.8);
  assert.equal(a.words[1].s, 0.3, 'words before the crowded ending keep their times');
});

test('nothing heard gives words spread by length across the line', () => {
  const [a] = alignScript({ lines: [line('a bb ccc', 1, 4)], heard: [] });
  assert.equal(a.match, 0);
  assert.ok(Math.abs(a.words[0].s - 1) < 1e-6 && Math.abs(a.words[2].e - 4) < 1e-6);
});

test('similarity: numbers and short words must be equal', () => {
  assert.equal(similarity('543', '543'), 1);
  assert.equal(similarity('543', '544'), 0);
  assert.equal(similarity('cat', 'cut'), 0);
  assert.ok(similarity('parliament', 'parliment') > 0.8);
  assert.deepEqual(weightedWords('a bb', 0, 1).map((w) => w.w), ['a', 'bb']);
});

test('a day of a month spoken as words matches the digits the recogniser writes', () => {
  const heard = 'Jesus died on March 25.'.split(' ').map((text, i) => ({ text, start: i, end: i + 0.8 }));
  const [line] = alignScript({ lines: [{ text: 'Jesus died on March twenty five.' }], heard });
  assert.equal(line.match, 1);
});
