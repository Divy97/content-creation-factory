// Where a take of several lines is cut. A cut inside a word puts a stray syllable at the end of one line and takes it
// off the start of the next, which is heard as a stutter.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RATE, cutPoints } from '../../scripts/voice/mix.mjs';

/** A tone on each [start, end], silence elsewhere. */
function take(seconds, runs) {
  const x = new Int16Array(Math.round(seconds * RATE));
  for (const [a, b] of runs) for (let i = Math.round(a * RATE); i < Math.round(b * RATE); i++) x[i] = 9000 * Math.sin((2 * Math.PI * 180 * i) / RATE);
  return x;
}

test('a boundary heard after the first word of the next line still cuts in the pause between the lines', () => {
  // Line one ends at 2.0. "Here" is 2.7 to 2.85, and the rest of line two starts at 2.98.
  const x = take(5, [[0.1, 2.0], [2.7, 2.85], [2.98, 4.8]]);
  const [cut] = cutPoints(x, [[2.85, 2.98]]);
  assert.ok(cut > 2.0 && cut < 2.7, `cut at ${cut}`);
});

test('a boundary heard before the last word of a line still cuts in the pause after it', () => {
  const x = take(5, [[0.1, 1.6], [1.72, 2.0], [2.6, 4.8]]);
  const [cut] = cutPoints(x, [[1.6, 1.72]]);
  assert.ok(cut > 2.0 && cut < 2.6, `cut at ${cut}`);
});

test('a longer pause far from the boundary does not take the cut', () => {
  const x = take(6, [[0.1, 1.0], [2.2, 3.0], [3.3, 5.8]]);
  const [cut] = cutPoints(x, [[3.0, 3.3]]);
  assert.ok(cut > 3.0 && cut < 3.3, `cut at ${cut}`);
});

test('with no pause near the boundary, the cut goes to a place close to it', () => {
  const [cut] = cutPoints(take(4, [[0.1, 3.8]]), [[2.0, 2.0]]);
  assert.ok(Math.abs(cut - 2.0) <= 0.13, `cut at ${cut}`);
});
