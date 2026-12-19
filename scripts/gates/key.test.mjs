import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { keyPixels, layerAlpha, maskLayer, maskLayerFile } from '../images/key.mjs';
import { decode, encode } from '../images/pixels.mjs';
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

// Mask tests use a full 1080 px width, the size the grow and feather are defined at, and a short height to stay quick.
const MW = 1080;
const MH = 300;
const CX = 540;
const CY = 150;

// A textured frame with a gilt disc of radius 50. `grain` makes two renders of one scene differ, as a model redraw does.
function frame({ dx = 0, dy = 0, grain = 0, seed = 1 } = {}) {
  const data = Buffer.alloc(MW * MH * 4, 255);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const i = (y * MW + x) * 4;
    const hash = Math.sin(x * 12.9898 + y * 78.233 + seed * 3.1) * 43758.5453;
    const n = (hash - Math.floor(hash) - 0.5) * 2 * grain;
    let c = [60 + x * 0.1 + 15 * Math.sin(y / 11), 70 + y * 0.1, 90 + 12 * Math.sin(x / 7)];
    const d = Math.hypot(x - CX - dx, y - CY - dy);
    if (d < 50) c = [200 + 20 * Math.sin(d / 5), 150 + 15 * Math.sin(d / 5), 90];
    for (let k = 0; k < 3; k++) data[i + k] = Math.max(0, Math.min(255, c[k] + n));
  }
  return { w: MW, h: MH, data };
}

// What the model hands back for a layer: its own redraw of the element, shifted, on flat green.
function redrawnLayer(dx, dy) {
  const img = frame({ dx, dy, grain: 8, seed: 9 });
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    if (Math.hypot(x - CX - dx, y - CY - dy) < 50) continue;
    const i = (y * MW + x) * 4;
    img.data[i] = 0; img.data[i + 1] = 255; img.data[i + 2] = 0;
  }
  return img;
}

test('a layer redrawn a few px off still carries the keyframe pixels exactly', () => {
  const keyframe = frame();
  const layer = maskLayer(keyframe, keyPixels(redrawnLayer(2, 2), 'green'));
  let inside = 0;
  for (let p = 0; p < MW * MH; p++) {
    if (layer.data[p * 4 + 3] === 0) continue;
    inside++;
    for (let k = 0; k < 3; k++) assert.equal(layer.data[p * 4 + k], keyframe.data[p * 4 + k], `pixel ${p} channel ${k}`);
  }
  assert.ok(inside > 0);
  // The whole disc of the keyframe is covered, though the redraw sat nearly 3 px away.
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    if (Math.hypot(x - CX, y - CY) < 49) assert.equal(layer.data[(y * MW + x) * 4 + 3], 255, `disc pixel ${x},${y}`);
  }
  assert.deepEqual(keyedReasons(layer, 'green'), []);
});

test('a layer redrawn 5 px off keeps the keyframe pixels and covers the core of the element', () => {
  const keyframe = frame();
  const layer = maskLayer(keyframe, keyPixels(redrawnLayer(4, 3), 'green'));
  for (let p = 0; p < MW * MH; p++) {
    if (layer.data[p * 4 + 3] === 0) continue;
    for (let k = 0; k < 3; k++) assert.equal(layer.data[p * 4 + k], keyframe.data[p * 4 + k]);
  }
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    if (Math.hypot(x - CX, y - CY) < 44) assert.equal(layer.data[(y * MW + x) * 4 + 3], 255);
  }
});

test('the mask is grown and feathered: solid inside, a short ramp at the edge, nothing far away', () => {
  const alpha = layerAlpha(keyPixels(redrawnLayer(0, 0), 'green'));
  const at = (x, y) => alpha[y * MW + x];
  assert.equal(at(CX, CY), 255);
  assert.equal(at(CX, CY + 50 + 6), 0);
  assert.ok(at(CX, CY + 50 + 2) > 0, 'grown past the model edge');
  const ramp = [];
  for (let y = CY + 40; y < CY + 70; y++) if (at(CX, y) > 0 && at(CX, y) < 255) ramp.push(y);
  assert.ok(ramp.length >= 1 && ramp.length <= 3, `feather is ${ramp.length} px`);
});

test('a layer with no element leaves an empty mask that the gate refuses', () => {
  const blank = { w: MW, h: MH, data: Buffer.alloc(MW * MH * 4) };
  for (let i = 0; i < blank.data.length; i += 4) { blank.data[i + 1] = 255; blank.data[i + 3] = 255; }
  const layer = maskLayer(frame(), keyPixels(blank, 'green'));
  assert.match(keyedReasons(layer, 'green')[0], /empty/);
});

test('a layer image of another size is scaled to the keyframe before it is keyed', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'factory-mask-'));
  const keyframe = frame();
  const small = redrawnLayer(0, 0);
  await encode(join(dir, 'kf.png'), keyframe);
  // Half size, as a provider that returns another resolution would.
  const half = { w: MW / 2, h: MH / 2, data: Buffer.alloc((MW / 2) * (MH / 2) * 4, 255) };
  for (let y = 0; y < half.h; y++) for (let x = 0; x < half.w; x++) {
    const from = (y * 2 * MW + x * 2) * 4;
    half.data.set(small.data.subarray(from, from + 4), (y * half.w + x) * 4);
  }
  await encode(join(dir, 'raw.png'), half);
  const { keyed } = await maskLayerFile(join(dir, 'raw.png'), join(dir, 'kf.png'), join(dir, 'out.png'), 'green');
  assert.equal(keyed.w, MW);
  const out = await decode(join(dir, 'out.png'));
  assert.equal(out.w, MW);
  assert.equal(out.data[(CY * MW + CX) * 4 + 3], 255);
  assert.equal(out.data[(CY * MW + CX) * 4], keyframe.data[(CY * MW + CX) * 4]);
});
