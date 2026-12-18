import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cutsFor } from './cuts.mjs';

const STAGES_DIR = fileURLToPath(new URL('../stages/', import.meta.url));

export class NotBuilt extends Error {}

async function loadModule(name, cut) {
  const file = join(STAGES_DIR, `${name}.mjs`);
  if (!existsSync(file)) throw new NotBuilt(`stage module ${name} is not built yet`);
  return (await import(pathToFileURL(file).href)).default(cut);
}

const BEFORE_DRAFT = ['brief', 'research', 'cliches', 'concepts', 'pool', 'judge', 'look', 'peaks', 'pick', 'style', 'script'];

/**
 * The full stage list for this run, in order, as { id, load }. Nothing is imported until the
 * runner reaches a stage. `load` is replaceable so tests can supply stages.
 */
export function stagesFor(run, load = loadModule) {
  const cuts = cutsFor(run);
  const byId = Object.fromEntries(cuts.map((c) => [c.id, c]));
  const S = (id, module, cut) => ({ id, load: () => load(module, cut) });
  const steps = (id, modules = ['assets', 'build', 'render']) => modules.map((m) => S(`${m}:${id}`, m, byId[id]));
  const isLang = (c) => c.id !== 'draft' && c.id !== 'final' && !c.id.startsWith('fix-');

  return [
    ...BEFORE_DRAFT.map((m) => S(m, m)),
    S('voice', 'voice', byId.draft),
    S('direction', 'direction', byId.draft),
    ...steps('draft'),
    S('critique', 'critique', byId.draft),
    S('revise', 'revise', byId.final),
    ...steps('final'),
    ...run.state.fixes.flatMap((f) => [S(`fix:${f.n}`, 'fix', byId[`fix-${f.n}`]), ...steps(`fix-${f.n}`)]),
    ...cuts.filter(isLang).flatMap((c) => [
      S(`translate:${c.id}`, 'translate', c), S(`voice:${c.id}`, 'voice', c), ...steps(c.id, ['build', 'render']),
    ]),
  ];
}
