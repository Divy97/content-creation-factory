// Optional check for lettering baked into an image. It needs `tesseract` and is skipped without it.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);
let present;

export function hasTesseract() {
  present ??= exec('tesseract', ['--version']).then(() => true, () => false);
  return present;
}

/** Words the OCR reads with high confidence. Texture gives low confidence and short junk, so both are filtered. */
export async function findText(file, { minConf = 80 } = {}) {
  const { stdout } = await exec('tesseract', [file, 'stdout', '--psm', '11', '-l', 'eng', 'tsv'], { timeout: 60_000, maxBuffer: 32 * 1024 * 1024 });
  const words = [];
  for (const row of stdout.split('\n').slice(1)) {
    const c = row.split('\t');
    const conf = Number(c[10]);
    const t = (c[11] ?? '').trim();
    if (conf >= minConf && /^[\p{L}\p{N}]{3,}$/u.test(t)) words.push(t);
  }
  return words;
}

export async function textReasons(file) {
  if (!(await hasTesseract())) return [];
  let words;
  try { words = await findText(file); } catch { return []; }
  return words.length ? [`the image contains lettering ("${words.slice(0, 4).join(' ')}"); draw no text, letters, numbers or logos at all`] : [];
}
