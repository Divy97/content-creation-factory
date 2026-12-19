// Chroma key on raw rgba, in plain node.
// The key is judged by chroma (how far the key channels stand above the others), not by
// distance to one exact colour. Yellow, cream, white and brown have no chroma towards green
// or magenta, so warm glows and translucent tissue stay opaque. Only pixels that lean to the
// key lose alpha, and edge pixels are unmixed from the key colour and despilled.
import { blur, decode, dilate, encode } from './pixels.mjs';

export const KEYS = {
  green: { hex: '#00FF00', rgb: [0, 255, 0], name: 'pure green' },
  magenta: { hex: '#FF00FF', rgb: [255, 0, 255], name: 'pure magenta' },
};

// 3: a layer is the keyframe's own pixels under the model's keyed mask (see maskLayerFile).
export const KEY_VERSION = 3;

// Chroma towards the key and the brightness of the key channels.
const chroma = {
  green: (r, g, b) => [g - Math.max(r, b), g],
  magenta: (r, g, b) => [Math.min(r, b) - g, Math.min(r, b)],
};

const LO = 0.12;
const HI = 0.88;
const MIN_SPECK = 150;

function estimateKey(data, which) {
  const f = chroma[which];
  const sum = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    const [c] = f(data[i], data[i + 1], data[i + 2]);
    if (c >= 150) {
      sum[0] += data[i]; sum[1] += data[i + 1]; sum[2] += data[i + 2];
      n++;
    }
  }
  if (n < data.length / 4 / 50) return { rgb: KEYS[which].rgb, found: false };
  return { rgb: sum.map((v) => v / n), found: true };
}

/** Keys raw rgba in place and returns { data, stats }. */
export function keyPixels({ w, h, data }, which = 'green') {
  const f = chroma[which];
  const out = Buffer.from(data);
  const key = estimateKey(data, which);
  const [K0] = f(...key.rgb);
  const alpha = new Float32Array(w * h);

  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const [c, s] = f(r, g, b);
    if (c <= 0) { alpha[p] = 1; continue; }
    const k = c / K0;
    let a = 1 - Math.min(1, Math.max(0, (k - LO) / (HI - LO)));
    // Dark patches of the key (soft shadows) keep their hue but lose brightness.
    if (s >= 70) a = Math.min(a, 1 - Math.min(1, Math.max(0, (c / s - 0.8) / 0.15)));
    alpha[p] = a;
  }

  dropSpecks(alpha, w, h);

  const kr = key.rgb;
  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    const a = alpha[p];
    if (a >= 1) {
      const [c] = f(data[i], data[i + 1], data[i + 2]);
      if (c > 0) despill(out, i, which);
      continue;
    }
    if (a <= 0) { out[i] = out[i + 1] = out[i + 2] = out[i + 3] = 0; continue; }
    for (let ch = 0; ch < 3; ch++) {
      const v = (data[i + ch] - (1 - a) * kr[ch]) / a;
      out[i + ch] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
    despill(out, i, which);
    out[i + 3] = Math.round(a * 255);
  }

  let opaque = 0;
  for (let p = 0; p < w * h; p++) if (out[p * 4 + 3] >= 128) opaque++;
  return { w, h, data: out, stats: { opaque: opaque / (w * h), keyFound: key.found } };
}

function despill(buf, i, which) {
  const r = buf[i], g = buf[i + 1], b = buf[i + 2];
  if (which === 'green') {
    const m = Math.max(r, b);
    if (g > m) buf[i + 1] = m;
  } else {
    const m = buf[i + 1];
    if (r > m && b > m) {
      buf[i] = Math.max(m, Math.min(r, (r + m) / 2));
      buf[i + 2] = Math.max(m, Math.min(b, (b + m) / 2));
    }
  }
}

// Removes small opaque islands: noise and flecks the model left in the key colour.
function dropSpecks(alpha, w, h) {
  const seen = new Uint8Array(w * h);
  const stack = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || alpha[s] < 0.5) continue;
    const comp = [];
    seen[s] = 1;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop();
      comp.push(p);
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0 && !seen[p - 1] && alpha[p - 1] >= 0.5) { seen[p - 1] = 1; stack.push(p - 1); }
      if (x < w - 1 && !seen[p + 1] && alpha[p + 1] >= 0.5) { seen[p + 1] = 1; stack.push(p + 1); }
      if (y > 0 && !seen[p - w] && alpha[p - w] >= 0.5) { seen[p - w] = 1; stack.push(p - w); }
      if (y < h - 1 && !seen[p + w] && alpha[p + w] >= 0.5) { seen[p + w] = 1; stack.push(p + w); }
    }
    if (comp.length < MIN_SPECK * (w * h) / (1024 * 1536)) for (const p of comp) alpha[p] = 0;
  }
}

// The model redraws a layer, so its pixels never line up with the keyframe. Only its silhouette is used.
// Sizes are for a 1080 px wide frame: the grow covers a redraw that sits a few px off, the feather hides the edge.
export const MASK = { threshold: 128, grow: 3, feather: 1 };

/** Keyed rgba -> alpha bytes: thresholded, grown, then feathered. */
export function layerAlpha({ w, h, data }, opts = MASK) {
  const hard = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) hard[p] = data[p * 4 + 3] >= opts.threshold ? 1 : 0;
  const grown = dilate(hard, w, h, Math.max(1, Math.round((opts.grow * w) / 1080)));
  const soft = blur(Float32Array.from(grown), w, h, opts.feather);
  return Uint8Array.from(soft, (v) => Math.round(v * 255));
}

/** A layer cut from `keyframe` (same size as `keyed`): its pixels, the model's silhouette. */
export function maskLayer(keyframe, keyed, opts = MASK) {
  const alpha = layerAlpha(keyed, opts);
  const data = Buffer.from(keyframe.data);
  for (let p = 0; p < alpha.length; p++) data[p * 4 + 3] = alpha[p];
  return { w: keyframe.w, h: keyframe.h, data };
}

/**
 * Keys the model's layer at `raw`, then writes `output` made of the keyframe's pixels under that mask.
 * Returns the model's keyed image too, which is what the key-colour residue gate judges.
 */
export async function maskLayerFile(raw, keyframeFile, output, which = 'green') {
  const keyframe = await decode(keyframeFile);
  let img = await decode(raw);
  if (img.w !== keyframe.w || img.h !== keyframe.h) img = await decode(raw, { size: { w: keyframe.w, h: keyframe.h } });
  const keyed = keyPixels(img, which);
  await encode(output, maskLayer(keyframe, keyed));
  return { keyed, stats: keyed.stats };
}
