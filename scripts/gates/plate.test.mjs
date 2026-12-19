import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { encode } from '../images/pixels.mjs';
import { keyPixels, maskLayer } from '../images/key.mjs';
import { changeInside, checkRemoved } from './drift.mjs';

const W = 360;
const H = 640;
const R = 80;

// A textured scene with a gilt disc. `grain` and `seed` make a redraw of it, `dx`, `dy` move the disc.
function scene({ disc = true, dx = 0, dy = 0, grain = 0, seed = 1, tone = [200, 150, 90] } = {}) {
  const data = Buffer.alloc(W * H * 4, 255);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const hash = Math.sin(x * 12.9898 + y * 78.233 + seed * 3.1) * 43758.5453;
    const n = (hash - Math.floor(hash) - 0.5) * 2 * grain;
    let c = [60 + x * 0.1 + 20 * Math.sin(x / 9) + 15 * Math.sin(y / 13), 70 + y * 0.05 + 18 * Math.sin((x + y) / 11), 90 + 14 * Math.sin(x / 17)];
    const d = Math.hypot(x - dx - W / 2, y - dy - H / 2);
    if (disc && d < R) c = [tone[0] + 20 * Math.sin(d / 6), tone[1] + 15 * Math.sin(d / 6), tone[2]];
    for (let k = 0; k < 3; k++) data[i + k] = Math.max(0, Math.min(255, c[k] + n));
  }
  return { w: W, h: H, data };
}

async function files(plate, tone) {
  const dir = mkdtempSync(join(tmpdir(), 'factory-plate-'));
  const keyframe = scene({ tone });
  const raw = scene({ dx: 5, dy: 3, grain: 8, seed: 7, tone });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (Math.hypot(x - 5 - W / 2, y - 3 - H / 2) < R) continue;
    const i = (y * W + x) * 4;
    raw.data[i] = 0; raw.data[i + 1] = 255; raw.data[i + 2] = 0;
  }
  const layer = maskLayer(keyframe, keyPixels(raw, 'green'));
  await Promise.all([encode(join(dir, 'kf.png'), keyframe), encode(join(dir, 'plate.png'), plate), encode(join(dir, 'layer.png'), layer)]);
  return { kf: join(dir, 'kf.png'), plate: join(dir, 'plate.png'), layers: [{ id: 'frame', file: join(dir, 'layer.png'), isolate: 'the gilt frame' }] };
}
const judge = async (plate, tone) => {
  const f = await files(plate, tone);
  return checkRemoved(f.kf, f.plate, f.layers);
};

test('a plate identical to the keyframe fails and names the layer', async () => {
  const reasons = await judge(scene());
  assert.equal(reasons.length, 1);
  assert.match(reasons[0], /gilt frame.*layer frame.*still in the plate/);
});

test('a plate that redrew the element, shifted and grainy, still fails', async () => {
  for (const [dx, dy, grain] of [[0, 0, 6], [2, 2, 8], [6, 4, 8], [0, 0, 12]]) {
    assert.equal((await judge(scene({ dx, dy, grain, seed: 4 }))).length, 1, `shift ${dx},${dy} grain ${grain}`);
  }
});

test('a plate with the element painted out passes, even for an element close to the background in tone', async () => {
  for (const tone of [[200, 150, 90], [140, 120, 110], [120, 110, 120]]) {
    assert.deepEqual(await judge(scene({ disc: false, grain: 6, seed: 5 }), tone), [], `tone ${tone}`);
  }
});

test('each layer is judged on its own silhouette', async () => {
  const f = await files(scene({ disc: false, grain: 6, seed: 5 }));
  // A second layer high in the frame, where the keyframe has no disc and the plate matches it: its element was never removed.
  const raw = scene({ dy: -250 });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (Math.hypot(x - W / 2, y - 250 - H / 2) < R) continue;
    const i = (y * W + x) * 4;
    raw.data[i] = 0; raw.data[i + 1] = 255; raw.data[i + 2] = 0;
  }
  const top = join(f.kf.replace(/kf\.png$/, ''), 'top.png');
  await encode(top, maskLayer(scene(), keyPixels(raw, 'green')));
  const reasons = await checkRemoved(f.kf, f.plate, [...f.layers, { id: 'banner', file: top, isolate: 'the banner' }]);
  assert.equal(reasons.length, 1);
  assert.match(reasons[0], /banner/);
});

test('changeInside averages the red, green and blue change over the mask only', () => {
  const a = Buffer.from([10, 10, 10, 255, 100, 100, 100, 255]);
  const b = Buffer.from([40, 10, 10, 255, 0, 0, 0, 255]);
  assert.equal(changeInside(a, b, [1, 0]), 10);
  assert.equal(changeInside(a, b, [0, 0]), null);
});
