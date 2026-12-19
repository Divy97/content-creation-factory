// `factory.mjs pick <run> <concept id>`. A bad id changes nothing.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** The ids the user may pick: the judge's top three. */
export function validIds(runDir) {
  const j = JSON.parse(readFileSync(join(runDir, 'judge.json'), 'utf8'));
  return (j.ranking ?? []).slice(0, 3).map((r) => r.id);
}

/**
 * @param {string | { path: (rel: string) => string }} run a run folder, or a Run
 * @param {string} id
 * @returns {{ ok: boolean, message: string }}
 */
export function pick(run, id) {
  const dir = resolve(typeof run === 'string' ? run : run.path('.'));
  if (!existsSync(join(dir, 'judge.json'))) {
    return { ok: false, message: 'There is nothing to pick yet. The judge has not finished. Run next first.' };
  }
  const want = String(id ?? '').trim().toUpperCase();
  const valid = validIds(dir);
  if (!valid.includes(want)) {
    return { ok: false, message: `${id ? `"${id}" is not` : 'No id given, and it must be'} one of the top three. Valid ids: ${valid.join(', ')}.` };
  }
  mkdirSync(dir, { recursive: true });
  const tmp = join(dir, `.pick.json.${process.pid}.tmp`);
  writeFileSync(tmp, `${JSON.stringify({ conceptId: want }, null, 2)}\n`);
  renameSync(tmp, join(dir, 'pick.json'));
  return { ok: true, message: `Picked ${want}. Run next to continue.` };
}

/** The entry `factory.mjs pick <run> <id>` calls. */
export default (run, [id]) => {
  const r = pick(run, id);
  return r.ok ? { picked: String(id).trim().toUpperCase(), message: r.message } : { error: r.message };
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , runDir, id] = process.argv;
  const r = pick(runDir, id);
  console.log(r.message);
  process.exit(r.ok ? 0 : 1);
}
