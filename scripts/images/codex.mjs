// Image generation through `codex exec` on a ChatGPT login, no API key.
// Every job runs in its own temporary folder. Codex also keeps every picture of every session under
// <codex home>/generated_images/<session id>/, and a job has been seen copying a parallel job's picture from there.
// So the picture is taken from the job's own session folder, never on the word of the model that copied it.
import { spawn, execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { probeSize, toPng } from './pixels.mjs';

const exec = promisify(execFile);
const live = new Set();
process.on('exit', () => { for (const p of live) try { process.kill(-p.pid, 'SIGKILL'); } catch {} });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const sha = async (f) => createHash('sha256').update(await readFile(f)).digest('hex');

let ready;
/** { ok, model, reason }. Logged in, image_generation known, and a model to ask. Cached per process. */
export function codexStatus() {
  ready ??= probe();
  return ready;
}

async function probe() {
  const run = (args) => exec('codex', args, { timeout: 30000, maxBuffer: 64 * 1024 * 1024 }).then((r) => r.stdout + r.stderr);
  try {
    if (!/logged in/i.test(await run(['login', 'status']))) return { ok: false, reason: 'codex is not logged in' };
    const feat = (await run(['features', 'list'])).split('\n').find((l) => l.startsWith('image_generation'));
    if (!feat || /removed/.test(feat)) return { ok: false, reason: 'this codex has no image_generation feature' };
    const model = process.env.FACTORY_CODEX_MODEL || firstListed(await run(['debug', 'models']));
    if (!model) return { ok: false, reason: 'codex lists no model' };
    return { ok: true, model };
  } catch (e) {
    return { ok: false, reason: e.code === 'ENOENT' ? 'codex is not installed' : 'codex did not answer' };
  }
}

// The chat model only drives Codex's image tool, so the cheapest listed model makes the same pictures
// and spends far less of the ChatGPT plan. Set FACTORY_CODEX_MODEL to force another.
const PREFERRED = ['gpt-5.6-luna', 'gpt-6-luna', 'gpt-6.3-astra'];

function firstListed(json) {
  try {
    const listed = JSON.parse(json).models.filter((m) => m.visibility === 'list').map((m) => m.slug);
    return PREFERRED.find((m) => listed.includes(m)) ?? listed[0];
  } catch {
    return undefined;
  }
}

/** The session id codex prints in its header, before the prompt. */
export const sessionOf = (head) => head.match(/^session id:\s*([0-9a-f][0-9a-f-]{20,})\s*$/im)?.[1] ?? null;

const pictureStore = () => join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'generated_images');

/**
 * This job's picture: from its own session folder, or, when codex kept none there, the one in the job folder
 * as long as it is not a copy of another session's picture.
 */
export async function ownPicture({ dir, session, startedAt, refHashes, store = pictureStore() }) {
  if (session) {
    const mine = await findOutput(join(store, session), startedAt, refHashes).catch(() => ({ file: null }));
    if (mine.file) return mine;
  }
  const { file } = await findOutput(dir, startedAt, refHashes);
  if (file && (await isForeign(file, store, session))) return { file: null, foreign: true };
  return { file };
}

async function isForeign(file, store, session) {
  const { size } = await stat(file);
  let hash;
  for (const other of await readdir(store).catch(() => [])) {
    if (other === session) continue;
    for (const name of await readdir(join(store, other)).catch(() => [])) {
      const f = join(store, other, name);
      const st = await stat(f).catch(() => null);
      if (st?.size !== size) continue;
      hash ??= await sha(file);
      if ((await sha(f)) === hash) return true;
    }
  }
  return false;
}

export function runCodex(args, prompt, cwd, timeoutMs, bin = 'codex') {
  return new Promise((resolveRun) => {
    const p = spawn(bin, args, { cwd, detached: true, stdio: ['pipe', 'pipe', 'pipe'] });
    live.add(p);
    let tail = '';
    let head = '';
    const keep = (d) => {
      tail = (tail + d).slice(-2000);
      if (head.length < 4000) head += d;
    };
    p.stdout.on('data', keep);
    p.stderr.on('data', keep);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try { process.kill(-p.pid, 'SIGKILL'); } catch {}
    }, timeoutMs);
    p.on('error', (e) => { clearTimeout(timer); live.delete(p); resolveRun({ code: -1, tail: e.message, timedOut }); });
    p.on('close', (code) => { clearTimeout(timer); live.delete(p); resolveRun({ code, tail, timedOut, session: sessionOf(head) }); });
    p.stdin.on('error', () => {});
    p.stdin.end(prompt);
  });
}

/** The newest image this job wrote that is portrait, decodable, and not a copy of a reference. */
export async function findOutput(dir, startedAt, refHashes) {
  const names = (await readdir(dir)).filter((n) => /\.(png|jpe?g|webp)$/i.test(n));
  const found = [];
  for (const n of names) {
    const f = join(dir, n);
    const st = await stat(f);
    if (st.mtimeMs >= startedAt - 1000 && st.size > 10_000) found.push({ f, t: st.mtimeMs });
  }
  for (const { f } of found.sort((a, b) => b.t - a.t)) {
    if (refHashes.has(await sha(f))) continue;
    try {
      const { w, h } = await probeSize(f);
      if (h > w) return { file: f };
    } catch {}
  }
  return { file: null, saw: found.length };
}

export async function generate({ prompt, refs = [], out, timeoutMs = 300_000, retries = 2 }) {
  const status = await codexStatus();
  if (!status.ok) throw new Error(`codex cannot make images: ${status.reason}. Run /factory:doctor.`);
  const refPaths = refs.map((r) => resolve(r));
  const refHashes = new Set(await Promise.all(refPaths.map(sha)));
  let why = '';

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt) await sleep(2000 * attempt);
    const dir = await mkdtemp(join(tmpdir(), 'factory-codex-'));
    const target = join(dir, 'image.png');
    const full = `${prompt}\n\nUse your built-in image generation tool to render exactly ONE image for this brief. Portrait 9:16 (the closest supported size). Save the final image to ${target}. Do not ask for confirmation. Do not substitute code, SVG or PIL drawings. If reference images are attached, treat them as references for the style, framing and content the brief names.\n`;
    const args = ['exec', '--cd', dir, '-s', 'workspace-write', '--skip-git-repo-check', '-m', status.model,
      '-c', 'model_reasoning_effort=low', '--enable', 'image_generation', ...refPaths.flatMap((r) => ['-i', r]), '-'];
    const startedAt = Date.now();
    try {
      const r = await runCodex(args, full, dir, timeoutMs);
      const { file, foreign } = await ownPicture({ dir, session: r.session, startedAt, refHashes });
      if (file) {
        await toPng(file, out);
        return;
      }
      why = foreign ? "codex saved a picture that belongs to another session" : r.timedOut ? `timed out after ${Math.round(timeoutMs / 1000)} s` : `codex exited ${r.code} without a portrait image: ${String(r.tail).replace(/\s+/g, ' ').slice(-240)}`;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  throw new Error(`codex image failed after ${retries + 1} tries: ${why}`);
}
