// Raw pixel access through ffmpeg, so no image library is needed.
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const BIG = 256 * 1024 * 1024;

export async function probeSize(file) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', file]);
  const m = /^(\d+)x(\d+)/.exec(stdout.trim());
  if (!m) throw new Error(`not an image: ${file}`);
  return { w: +m[1], h: +m[2] };
}

/** Decodes the first frame. With `size`, the image is scaled (area filter) to exactly that. */
export async function decode(file, { size, fmt = 'rgba' } = {}) {
  const { w, h } = size ?? (await probeSize(file));
  const vf = size ? ['-vf', `scale=${w}:${h}:flags=area`] : [];
  const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', file, '-frames:v', '1', ...vf, '-f', 'rawvideo', '-pix_fmt', fmt, '-'], { encoding: 'buffer', maxBuffer: BIG });
  const bpp = fmt === 'gray' ? 1 : 4;
  if (stdout.length !== w * h * bpp) throw new Error(`could not decode ${file}`);
  return { w, h, data: stdout };
}

export const gray = (file, w, h) => decode(file, { size: { w, h }, fmt: 'gray' }).then((i) => i.data);

/** Writes raw rgba as png or jpg, chosen by the extension of `out`. */
export function encode(out, { w, h, data }) {
  return new Promise((resolve, reject) => {
    const args = ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-i', '-', '-frames:v', '1'];
    if (/\.jpe?g$/i.test(out)) args.push('-q:v', '3', '-pix_fmt', 'yuvj420p');
    args.push(out);
    const p = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg encode failed: ${err.slice(-300)}`))));
    p.stdin.on('error', () => {});
    p.stdin.end(data);
  });
}

/** Converts any decodable image to a single-frame png. */
export async function toPng(input, out) {
  await run('ffmpeg', ['-v', 'error', '-y', '-i', input, '-frames:v', '1', out]);
}

/** Grows a 0/1 mask by `r` px in every direction (square window, two passes). Returns a new Uint8Array. */
export function dilate(mask, w, h, r) {
  const pass = (src, len, count, stride, step) => {
    const out = new Uint8Array(src.length);
    for (let line = 0; line < count; line++) {
      const base = line * stride;
      for (let i = 0; i < len; i++) {
        let hit = 0;
        for (let k = Math.max(0, i - r); k <= Math.min(len - 1, i + r) && !hit; k++) hit = src[base + k * step];
        out[base + i * step] = hit;
      }
    }
    return out;
  };
  return pass(pass(mask, w, h, w, 1), h, w, 1, w);
}

/** Box blur of a float mask with radius `r` (window 2r+1), edges clamped. Returns a new Float32Array. */
export function blur(mask, w, h, r) {
  const pass = (src, len, count, stride, step) => {
    const out = new Float32Array(src.length);
    for (let line = 0; line < count; line++) {
      const base = line * stride;
      for (let i = 0; i < len; i++) {
        let sum = 0;
        for (let k = -r; k <= r; k++) sum += src[base + Math.min(len - 1, Math.max(0, i + k)) * step];
        out[base + i * step] = sum / (2 * r + 1);
      }
    }
    return out;
  };
  return pass(pass(mask, w, h, w, 1), h, w, 1, w);
}
