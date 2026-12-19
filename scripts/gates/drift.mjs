// Camera drift between two frames that should share one camera.
// Many patches are matched by normalised cross-correlation. A robust fit of one
// translation plus one scale then separates a moved camera from content that changed
// (dough, hands), because changed patches disagree with the majority and drop out.
import { decode, dilate, gray } from '../images/pixels.mjs';

const W = 256;
const H = 448;
const PATCH = 32;
const RADIUS = 24;
const MIN_STD = 7;
const MIN_SCORE = 0.55;

function bestOffset(a, b, x0, y0) {
  let mean = 0;
  for (let y = 0; y < PATCH; y++) for (let x = 0; x < PATCH; x++) mean += a[(y0 + y) * W + x0 + x];
  mean /= PATCH * PATCH;
  let ss = 0;
  for (let y = 0; y < PATCH; y++) for (let x = 0; x < PATCH; x++) ss += (a[(y0 + y) * W + x0 + x] - mean) ** 2;
  const std = Math.sqrt(ss / (PATCH * PATCH));
  if (std < MIN_STD) return null;

  const side = 2 * RADIUS + 1;
  const scores = new Float64Array(side * side).fill(-1);
  let best = -1;
  let bi = -1;
  for (let dy = -RADIUS; dy <= RADIUS; dy++) {
    if (y0 + dy < 0 || y0 + dy + PATCH > H) continue;
    for (let dx = -RADIUS; dx <= RADIUS; dx++) {
      if (x0 + dx < 0 || x0 + dx + PATCH > W) continue;
      let sb = 0;
      let sbb = 0;
      let sab = 0;
      for (let y = 0; y < PATCH; y++) {
        const ra = (y0 + y) * W + x0;
        const rb = (y0 + dy + y) * W + x0 + dx;
        for (let x = 0; x < PATCH; x++) {
          const va = a[ra + x] - mean;
          const vb = b[rb + x];
          sb += vb;
          sbb += vb * vb;
          sab += va * vb;
        }
      }
      const n = PATCH * PATCH;
      const varB = sbb - (sb * sb) / n;
      if (varB < 1) continue;
      const score = sab / (std * Math.sqrt(n) * Math.sqrt(varB));
      const i = (dy + RADIUS) * side + dx + RADIUS;
      scores[i] = score;
      if (score > best) {
        best = score;
        bi = i;
      }
    }
  }
  if (bi < 0 || best < MIN_SCORE) return null;
  const bx = (bi % side) - RADIUS;
  const by = Math.floor(bi / side) - RADIUS;
  const sub = (m, c, p) => {
    const d = m - 2 * c + p;
    return d < 0 ? (0.5 * (m - p)) / d : 0;
  };
  const at = (dx, dy) => (Math.abs(dx) > RADIUS || Math.abs(dy) > RADIUS ? best : scores[(dy + RADIUS) * side + dx + RADIUS]);
  return {
    cx: x0 + PATCH / 2,
    cy: y0 + PATCH / 2,
    dx: bx + sub(at(bx - 1, by), best, at(bx + 1, by)),
    dy: by + sub(at(bx, by - 1), best, at(bx, by + 1)),
  };
}

const INLIER = 1.0;

// dx = tx + e * (cx - W/2), dy = ty + e * (cy - H/2), least squares on a set of patches.
function solve(set) {
  const n = set.length;
  let sx = 0, sy = 0, su = 0, sv = 0, suu = 0, suv = 0;
  for (const o of set) {
    const u = o.cx - W / 2;
    const v = o.cy - H / 2;
    sx += o.dx; sy += o.dy;
    su += u; sv += v;
    suu += u * u + v * v;
    suv += o.dx * u + o.dy * v;
  }
  const mu = su / n, mv = sv / n;
  const den = suu - n * (mu * mu + mv * mv);
  const e = den > 1e-6 ? (suv - (mu * sx + mv * sy)) / den : 0;
  return { tx: (sx - e * su) / n, ty: (sy - e * sv) / n, e };
}

const inliersOf = (obs, m) =>
  obs.filter((o) => Math.hypot(o.dx - m.tx - m.e * (o.cx - W / 2), o.dy - m.ty - m.e * (o.cy - H / 2)) <= INLIER);

// The camera is the motion that the most patches agree on. Patches on moving content
// (hands, dough) agree with each other too, but they are fewer than the static background.
function fit(obs) {
  let best = { inl: [], m: { tx: 0, ty: 0, e: 0 } };
  const consider = (m) => {
    if (Math.abs(m.e) > 0.06) return;
    const inl = inliersOf(obs, m);
    if (inl.length > best.inl.length) best = { inl, m };
  };
  for (const o of obs) consider({ tx: o.dx, ty: o.dy, e: 0 });
  for (let i = 0; i < obs.length; i++) for (let j = i + 1; j < obs.length; j++) consider(solve([obs[i], obs[j]]));
  let { inl, m } = best;
  for (let it = 0; it < 3 && inl.length >= 3; it++) {
    m = solve(inl);
    inl = inliersOf(obs, m);
  }
  return { ...m, inliers: inl.length };
}

/** Camera move from `refFile` to `file`. Shifts are fractions of the image width, scale is 1 for no zoom. */
export async function measureDrift(refFile, file) {
  const [a, b] = await Promise.all([gray(refFile, W, H), gray(file, W, H)]);
  const obs = [];
  for (let y0 = 0; y0 + PATCH <= H; y0 += PATCH) {
    for (let x0 = 0; x0 + PATCH <= W; x0 += PATCH) {
      const o = bestOffset(a, b, x0, y0);
      if (o) obs.push(o);
    }
  }
  if (obs.length < 4) return { shiftX: 0, shiftY: 0, scale: 1, inliers: 0, patches: obs.length };
  const f = fit(obs);
  return { shiftX: f.tx / W, shiftY: f.ty / W, scale: 1 + f.e, inliers: f.inliers, patches: obs.length };
}

// `minShare` is how much of the textured background must line up. Two shots of one film share paper, palette and props,
// so a picture of the wrong shot can line up on a few patches: one got through with 12 of 54 (0.22). The lowest
// right pose on file scores 0.32. Other wrong shots score up to 0.47, so this is a backstop, not proof.
export const DRIFT_LIMITS = { shift: 0.006, scale: 0.01, minInliers: 6, minShare: 0.27 };
export const PLATE_LIMITS = { shift: 0.01, scale: 0.015, minInliers: 6 };

/** [] when `file` shares the camera of `refFile`, else the reasons, written to go into a prompt. */
export async function checkDrift(refFile, file, limits = DRIFT_LIMITS) {
  const m = await measureDrift(refFile, file);
  return driftReasons(m, limits);
}

export function driftReasons(m, limits = DRIFT_LIMITS) {
  if (m.inliers < limits.minInliers || m.inliers < (limits.minShare ?? 0) * m.patches) return ['the framing does not match the reference: too little of the background lines up'];
  const out = [];
  const shift = Math.hypot(m.shiftX, m.shiftY);
  if (shift > limits.shift) {
    const px = Math.round(shift * 1000);
    out.push(`the camera moved about ${px} px (of 1000) ${m.shiftX < 0 ? 'left' : 'right'} and ${m.shiftY < 0 ? 'up' : 'down'}; keep the camera and framing exactly as in the reference`);
  }
  if (Math.abs(m.scale - 1) > limits.scale) {
    out.push(`the view is ${m.scale > 1 ? 'zoomed in' : 'zoomed out'} by ${Math.round(Math.abs(m.scale - 1) * 100)} percent; keep the same zoom as the reference`);
  }
  return out;
}

// A plate is the keyframe with the moving elements gone. The model sometimes leaves one in, and then
// the cut-out lands on its twin. So inside each layer's silhouette the plate must differ from the
// keyframe. Judged on a small copy, in 0..255, averaged over red, green and blue.
const SEEN = { w: 270, h: 480 };
// Calibrated on synthetic scenes (see plate.test.mjs): a plate that kept the element, redrawn with noise and
// up to 6 px of shift, changes 0 to 10 inside the silhouette; one that painted the background over it
// changes 26 to 54, even when the element is close to the background in colour. 18 sits between.
export const PLATE_GONE = { minDiff: 18, grow: 1, solid: 64 };

/** Mean change inside the mask (a 0/1 array), or null for an empty mask. Pure. */
export function changeInside(a, b, mask) {
  let sum = 0;
  let n = 0;
  for (let p = 0; p < mask.length; p++) {
    if (!mask[p]) continue;
    const i = p * 4;
    sum += (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3;
    n++;
  }
  return n ? sum / n : null;
}

/** Reasons for each layer whose element the plate still shows. `layers` is [{ id, file, isolate }] with absolute files. */
export async function checkRemoved(keyframeFile, plateFile, layers, limits = PLATE_GONE) {
  if (!layers.length) return [];
  const [kf, plate] = await Promise.all([decode(keyframeFile, { size: SEEN }), decode(plateFile, { size: SEEN })]);
  const out = [];
  for (const layer of layers) {
    const art = await decode(layer.file, { size: SEEN });
    const solid = new Uint8Array(SEEN.w * SEEN.h);
    for (let p = 0; p < solid.length; p++) solid[p] = art.data[p * 4 + 3] >= limits.solid ? 1 : 0;
    const d = changeInside(kf.data, plate.data, dilate(solid, SEEN.w, SEEN.h, limits.grow));
    if (d !== null && d < limits.minDiff) {
      out.push(`${layer.isolate ?? `layer ${layer.id}`} (layer ${layer.id}) is still in the plate (it changed by only ${d.toFixed(0)} of 255 there): paint only what would be behind it and leave nothing of it, not even a lighter or shifted copy`);
    }
  }
  return out;
}

/** The plate gate: same camera as the keyframe, and none of the layer elements left in it. */
export async function checkPlate(keyframeFile, plateFile, layers, limits = PLATE_LIMITS) {
  const camera = await checkDrift(keyframeFile, plateFile, limits);
  return camera.length ? camera : checkRemoved(keyframeFile, plateFile, layers);
}
