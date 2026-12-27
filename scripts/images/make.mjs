// Makes one checked image: generate, gate, and on failure regenerate with the reasons in the prompt.
import { appendFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { imageReasons } from '../gates/image.mjs';
import { textReasons } from '../gates/text.mjs';
import { generate } from './providers.mjs';
import { withReasons } from './prompts.mjs';

export const MAX_FIXES = 2;

export class ImageFailed extends Error {}

/**
 * @param {object} o
 * @param {string} o.out        absolute path of the final file
 * @param {string} o.label      what to call this image in an error, for example "s02 layer hand"
 * @param {string[]} [o.refs]   absolute paths of reference images
 * @param {(tmp: string) => Promise<string[]>} [o.check] extra gate, run after the image gate
 * @param {(tmp: string) => Promise<void>} [o.commit]    moves outputs into place once everything passed
 * @param {object} [o.limits]  overrides for the image gate (a keyed layer is mostly flat key colour)
 * @param {boolean} [o.ocr]     look for baked-in text
 * @param {string} [o.logFile]  jsonl file that records provider and seconds
 */
export async function makeImage({ prompt, refs = [], out, label, provider, check, commit, ocr = false, logFile, limits }) {
  const tmp = join(dirname(out), `.part-${randomBytes(4).toString('hex')}.png`);
  let text = prompt;
  let reasons = [];
  const t0 = Date.now();
  try {
    for (let attempt = 0; attempt <= MAX_FIXES; attempt++) {
      if (attempt) text = withReasons(prompt, reasons);
      const used = await generate({ prompt: text, refs, out: tmp, provider });
      reasons = await imageReasons(tmp, limits);
      if (!reasons.length && ocr && used !== 'fake') reasons = await textReasons(tmp);
      if (!reasons.length && check) reasons = await check(tmp);
      if (!reasons.length) {
        if (commit) await commit(tmp);
        else await rename(tmp, out);
        const seconds = +((Date.now() - t0) / 1000).toFixed(1);
        if (logFile) appendFileSync(logFile, JSON.stringify({ label, provider: used, seconds, attempts: attempt + 1, out }) + '\n');
        return { provider: used, seconds, attempts: attempt + 1 };
      }
    }
  } finally {
    await rm(tmp, { force: true });
  }
  throw Object.assign(new ImageFailed(`${label}: still failing after ${MAX_FIXES + 1} tries: ${reasons.join('; ')}`), { reasons });
}
