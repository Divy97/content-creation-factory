import { createHash } from 'node:crypto';
import {
  existsSync, linkSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';

/** @param {string} dir  an existing run folder */
export function openRun(dir) {
  dir = resolve(dir);
  const state = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8'));
  state.stages ??= {};
  state.fixes ??= [];
  state.langs ??= [];
  const path = (rel) => {
    const p = resolve(dir, rel);
    if (p !== dir && !p.startsWith(dir + sep)) throw new Error(`path leaves the run folder: ${rel}`);
    return p;
  };
  const run = {
    dir,
    state,
    path,
    read: (rel) => readFileSync(path(rel), 'utf8'),
    json: (rel) => JSON.parse(run.read(rel)),
    exists: (rel) => existsSync(path(rel)),
    // Temporary file then rename, so a crash leaves the old file or none, never half of one.
    write(rel, data) {
      const p = path(rel);
      mkdirSync(dirname(p), { recursive: true });
      const body = typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data, null, 2) + '\n';
      writeFileSync(`${p}.tmp`, body);
      renameSync(`${p}.tmp`, p);
    },
    save: () => run.write('run.json', state),
  };
  return run;
}

export function createRun(dir, state) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'run.json'), JSON.stringify(state));
  return openRun(dir);
}

function treeHash(p) {
  if (!existsSync(p)) return 'missing';
  if (!statSync(p).isDirectory()) return createHash('sha256').update(readFileSync(p)).digest('hex');
  const h = createHash('sha256');
  for (const name of readdirSync(p).sort()) h.update(`${name}\0${treeHash(join(p, name))}\0`);
  return h.digest('hex');
}

/** Hash of a stage's version and the content of every input file. */
export function hashInputs(run, stage) {
  const h = createHash('sha256').update(`v${stage.version}`);
  for (const rel of stage.inputs(run)) h.update(`\0${rel}\0${treeHash(run.path(rel))}`);
  return h.digest('hex').slice(0, 16);
}

/** Moves existing files to .stale/<stamp>/ and returns where they went. */
export function moveToStale(run, rels) {
  const moved = [];
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  for (const rel of rels) {
    if (!run.exists(rel)) continue;
    const to = join('.stale', stamp, rel);
    mkdirSync(dirname(run.path(to)), { recursive: true });
    renameSync(run.path(rel), run.path(to));
    moved.push(to);
  }
  return moved;
}

const alive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};

export class Busy extends Error {
  constructor(pid) { super(`another factory command is running on this run (pid ${pid})`); this.pid = pid; }
}

/** Takes the run's lock, or throws Busy. A lock whose pid is dead is replaced. Returns release(). */
export function lock(dir) {
  const file = join(dir, '.lock');
  const mine = `${file}.${process.pid}`;
  writeFileSync(mine, String(process.pid));
  try {
    for (let attempt = 0; ; attempt++) {
      try { linkSync(mine, file); break; } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        let pid = NaN;
        try { pid = Number(readFileSync(file, 'utf8')); } catch {}
        if (alive(pid) || attempt > 1) throw new Busy(pid);
        try { unlinkSync(file); } catch {}
      }
    }
  } finally { unlinkSync(mine); }
  const release = () => {
    process.off('exit', release);
    try { if (readFileSync(file, 'utf8') === String(process.pid)) unlinkSync(file); } catch {}
  };
  process.on('exit', release);
  return release;
}

/** Locks the run, opens it, runs fn, and releases. Throws Busy when another process holds the lock. */
export async function withRun(dir, fn) {
  const release = lock(resolve(dir));
  try { return await fn(openRun(dir)); } finally { release(); }
}
