// Gate for any generated image: decodable, big enough, portrait, not blank.
import { decode, probeSize } from '../images/pixels.mjs';

export const IMAGE_LIMITS = { minW: 480, minH: 640, minRatio: 1.3, maxRatio: 2.1, minStd: 4, minRange: 40 };

export async function imageReasons(file, limits = IMAGE_LIMITS) {
  let size;
  try {
    size = await probeSize(file);
  } catch {
    return ['the output is not a decodable image'];
  }
  const { w, h } = size;
  const out = [];
  if (w < limits.minW || h < limits.minH) out.push(`the image is too small (${w}x${h})`);
  const ratio = h / w;
  if (ratio < limits.minRatio || ratio > limits.maxRatio) out.push(`the image is not portrait 9:16 (${w}x${h})`);
  try {
    const { data } = await decode(file, { size: { w: 64, h: 112 }, fmt: 'gray' });
    let sum = 0, sq = 0, lo = 255, hi = 0;
    for (const v of data) { sum += v; sq += v * v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const mean = sum / data.length;
    const std = Math.sqrt(sq / data.length - mean * mean);
    if (std < limits.minStd || hi - lo < limits.minRange) out.push('the image is blank or almost one flat colour');
  } catch {
    out.push('the output is not a decodable image');
  }
  return out;
}
