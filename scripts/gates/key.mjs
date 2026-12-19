// Gate for a keyed layer (rgba png): not empty, not the whole frame, and no key colour left on it.
import { decode } from '../images/pixels.mjs';

const STILL_KEY = { green: (r, g, b) => g - Math.max(r, b) > 48, magenta: (r, g, b) => Math.min(r, b) - g > 48 };
export const KEY_LIMITS = { residue: 0.005, minOpaque: 0.001, maxOpaque: 0.9 };
// A finished layer carries the keyframe's own pixels, so a green or magenta in them is real content.
// Residue is judged on the model's keyed output (see makeLayer), and the finished file only for empty or full.
export const LAYER_LIMITS = { ...KEY_LIMITS, residue: 1 };

export function keyedReasons({ w, h, data }, which = 'green', limits = KEY_LIMITS) {
  const still = STILL_KEY[which];
  let opaque = 0;
  let residue = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    opaque++;
    if (still(data[i], data[i + 1], data[i + 2])) residue++;
  }
  const frac = opaque / (w * h);
  if (frac < limits.minOpaque) return ['the layer is empty: keep the requested element in place and paint everything else the flat key colour'];
  if (frac > limits.maxOpaque) return ['the layer fills the whole frame: paint everything except the requested element the flat key colour'];
  const r = residue / opaque;
  if (r > limits.residue) return [`${(r * 100).toFixed(1)} percent of the element is still key coloured: keep the element free of the key colour, with no green or magenta tint on its edges`];
  return [];
}

export async function checkKeyed(file, which = 'green', limits) {
  return keyedReasons(await decode(file), which, limits);
}
