import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkDrift, driftReasons, measureDrift } from './drift.mjs';

const pose = (n) => fileURLToPath(new URL(`../../test/fixtures/images/pose-${n}.jpg`, import.meta.url));

// The hook test's stop-motion poses. Pose 11 is the one where the model moved the camera.
test('the drift gate passes poses 01, 10 and 12 and fails pose 11', async () => {
  const verdicts = [];
  for (const n of ['01', '10', '11', '12']) verdicts.push((await checkDrift(pose('01'), pose(n))).length ? 'fail' : 'ok');
  assert.deepEqual(verdicts, ['ok', 'ok', 'fail', 'ok']);
});

test('a failed pose says how the camera moved, in words a prompt can carry', async () => {
  const reasons = await checkDrift(pose('01'), pose('11'));
  assert.match(reasons.join(' '), /framing|camera|zoom/);
});

test('an identical image has no drift', async () => {
  const m = await measureDrift(pose('01'), pose('01'));
  assert.ok(Math.abs(m.shiftX) + Math.abs(m.shiftY) < 0.001);
  assert.ok(Math.abs(m.scale - 1) < 0.001);
});

test('a picture of another shot in the same world is refused, even when a few patches line up', () => {
  const still = { shiftX: 0.0005, shiftY: 0.0008, scale: 0.997 };
  assert.match(driftReasons({ ...still, inliers: 12, patches: 54 }).join(), /framing does not match/);
  assert.deepEqual(driftReasons({ ...still, inliers: 32, patches: 73 }), []);
});
