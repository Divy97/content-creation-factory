import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keyPixels } from '../images/key.mjs';
import { keyedReasons } from './key.mjs';

const W = 200;
const H = 300;

// A key colour field with a warm disc in the middle. `fringe` rims the disc with a ring of green.
function plate(key, { fringe = false } = {}) {
  const data = Buffer.alloc(W * H * 4, 255);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const d = Math.hypot(x - 100, y - 150);
    let c = key;
    if (d < 60) c = [200, 150, 90];
    else if (fringe && d < 70) c = [90, 230, 60];
    data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2];
  }
  return { w: W, h: H, data };
}

test('a clean layer keys to the disc and passes the gate', () => {
  const keyed = keyPixels(plate([0, 255, 0]), 'green');
  assert.deepEqual(keyedReasons(keyed, 'green'), []);
  assert.ok(keyed.stats.opaque > 0.1 && keyed.stats.opaque < 0.2);
});

test('a layer with a green fringe is keyed with the fringe removed', () => {
  const keyed = keyPixels(plate([0, 255, 0], { fringe: true }), 'green');
  assert.deepEqual(keyedReasons(keyed, 'green'), []);
});

test('the gate fails an unkeyed layer whose opaque pixels are still green', () => {
  const raw = plate([0, 255, 0], { fringe: true });
  for (let i = 3; i < raw.data.length; i += 4) raw.data[i] = 255;
  const reasons = keyedReasons(raw, 'green');
  assert.equal(reasons.length, 1);
  assert.match(reasons[0], /key colou?red|fills the whole frame/);
});

test('the gate fails a fringe above 0.5 percent of the opaque pixels', () => {
  const layer = keyPixels(plate([0, 255, 0]), 'green');
  let opaque = 0;
  for (let i = 3; i < layer.data.length; i += 4) if (layer.data[i] >= 128) opaque++;
  const target = Math.ceil(opaque * 0.02);
  let painted = 0;
  for (let i = 0; i < layer.data.length && painted < target; i += 4) {
    if (layer.data[i + 3] >= 128) { layer.data[i] = 0; layer.data[i + 1] = 255; layer.data[i + 2] = 0; painted++; }
  }
  assert.match(keyedReasons(layer, 'green')[0], /still key coloured/);
});

test('the gate fails an empty layer', () => {
  const empty = { w: W, h: H, data: Buffer.alloc(W * H * 4) };
  assert.match(keyedReasons(empty, 'green')[0], /empty/);
});

test('magenta keys the same way', () => {
  const keyed = keyPixels(plate([255, 0, 255], { fringe: false }), 'magenta');
  assert.deepEqual(keyedReasons(keyed, 'magenta'), []);
  assert.ok(keyed.stats.opaque > 0.1 && keyed.stats.opaque < 0.2);
});
