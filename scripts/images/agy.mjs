// Image generation through the local Antigravity CLI (`agy`) on a Google login, no API key.
// Same shape as codex.mjs: every job runs in its own temporary folder and the newest portrait image wins.
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { findOutput, runCodex, sha } from './codex.mjs';
import { toPng } from './pixels.mjs';

const exec = promisify(execFile);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ready;
/** { ok, reason }. The agy binary is installed. Cached per process. Login problems show up on the first image. */
export function agyStatus() {
  ready ??= exec('agy', ['--help'], { timeout: 15000 }).then(() => ({ ok: true }), (e) => ({ ok: false, reason: e.code === 'ENOENT' ? 'agy is not installed' : 'agy did not answer' }));
  return ready;
}

export async function generate({ prompt, refs = [], out, timeoutMs = 300_000, retries = 2 }) {
  const status = await agyStatus();
  if (!status.ok) throw new Error(`agy cannot make images: ${status.reason}.`);
  const refPaths = refs.map((r) => resolve(r));
  const refHashes = new Set(await Promise.all(refPaths.map(sha)));
  const refDirs = [...new Set(refPaths.map(dirname))];
  let why = '';

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt) await sleep(2000 * attempt);
    const dir = await mkdtemp(join(tmpdir(), 'factory-agy-'));
    const target = join(dir, 'image.png');
    const refLine = refPaths.length ? ` Look at these reference images first and treat them as references for the style, framing and content the brief names: ${refPaths.join(', ')}.` : '';
    const full = `${prompt}\n\nUse your built-in image generation tool to render exactly ONE image for this brief. Portrait 9:16 (the closest supported size).${refLine} Save the final image to ${target}. Do not ask for confirmation. Do not substitute code, SVG or PIL drawings. Reply with one line.`;
    const args = ['--dangerously-skip-permissions', '--effort', 'low', ...refDirs.flatMap((d) => ['--add-dir', d]), `--print=${full}`];
    const startedAt = Date.now();
    try {
      const r = await runCodex(args, '', dir, timeoutMs, 'agy');
      const { file } = await findOutput(dir, startedAt, refHashes);
      if (file) {
        await toPng(file, out);
        return;
      }
      why = r.timedOut ? `timed out after ${Math.round(timeoutMs / 1000)} s` : `agy exited ${r.code} without a portrait image: ${String(r.tail).replace(/\s+/g, ' ').slice(-240)}`;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  throw new Error(`agy image failed after ${retries + 1} tries: ${why}`);
}
