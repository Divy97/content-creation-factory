// The concept stages through the real runner: research is done, cards are written by the test,
// the judge is the canned one, and the run stops at the pick checkpoint, then goes on after a pick.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import pickEntry from '../../scripts/run/pick.mjs';
import { next } from '../../scripts/run/runner.mjs';
import { NotBuilt, stagesFor } from '../../scripts/run/stages.mjs';
import { createRun, openRun } from '../../scripts/run/store.mjs';
import { cards, fixtures } from './stubrun.mjs';

const noop = (id, outputs) => ({ id, kind: 'script', version: 1, inputs: () => [], outputs: () => outputs, run: async () => {} });
const stubbed = { brief: ['brief.json'], research: ['ledger.json'], look: [], peaks: [] };

// Stages other PRs own are stubs here. The F3 stages are the real modules.
const load = async (name, cut) => {
  if (name in stubbed) return noop(name, stubbed[name]);
  const mod = await import(`../../scripts/stages/${name}.mjs`).catch(() => null);
  if (!mod) throw new NotBuilt(`stage module ${name} is not built yet`);
  return mod.default(cut);
};

test('research to pick to the next stage, through the real runner', async () => {
  process.env.FACTORY_FAKE = '1';
  const dir = join(mkdtempSync(join(tmpdir(), 'f3-runner-')), '2026-12-19-delimitation');
  cpSync(join(fixtures, 'delimitation'), dir, { recursive: true });
  const stages = (run) => stagesFor(run, load);
  const run = openRun(createRun(dir, { created: 'now', lang: 'en' }).dir);
  const log = () => {};

  let r = await next(dir, { stagesFor: stages, log });
  assert.equal(r.stage, 'concepts');
  assert.equal(r.status, 'tasks');
  assert.equal(r.tasks.length, 4);
  assert.ok(r.parallel);
  for (const t of r.tasks) assert.ok(!openRun(dir).exists(t.out[0].split('/').slice(-2).join('/')));
  for (const s of ['g1', 'g2', 'g3', 'g4']) run.write(`concepts/${s}.json`, cards(s));

  r = await next(dir, { stagesFor: stages, log });
  assert.equal(r.status, 'checkpoint');
  assert.equal(r.stage, 'pick');
  assert.match(r.message, /\/factory:pick/);
  assert.ok(openRun(dir).exists('judge.md'));
  const top = openRun(dir).json('judge.json').ranking.slice(0, 3).map((x) => x.id);

  const bad = await pickEntry(openRun(dir), ['C99']);
  assert.match(bad.error, new RegExp(`Valid ids: ${top.join(', ')}`));
  assert.equal(openRun(dir).exists('pick.json'), false);
  const good = await pickEntry(openRun(dir), [top[0].toLowerCase()]);
  assert.equal(good.picked, top[0]);

  r = await next(dir, { stagesFor: stages, log });
  assert.equal(r.status, 'failed');
  assert.equal(r.stage, 'style');
  // The style stage is built now, but this fixture has no look.json, so it fails there.
  assert.doesNotMatch(r.help, /not built yet/);
  const done = Object.keys(openRun(dir).state.stages);
  assert.ok(['cliches', 'concepts', 'pool', 'judge', 'pick'].every((id) => done.includes(id)));
});

test('a second next with nothing changed skips the concept stages', async () => {
  process.env.FACTORY_FAKE = '1';
  const dir = join(mkdtempSync(join(tmpdir(), 'f3-skip-')), '2026-12-19-delimitation');
  cpSync(join(fixtures, 'delimitation'), dir, { recursive: true });
  const run = createRun(dir, { created: 'now', lang: 'en' });
  for (const s of ['g1', 'g2', 'g3', 'g4']) run.write(`concepts/${s}.json`, cards(s));
  const lines = [];
  const stages = (r) => stagesFor(r, load);
  await next(dir, { stagesFor: stages, log: () => {} });
  await next(dir, { stagesFor: stages, log: (s) => lines.push(s) });
  for (const id of ['cliches', 'concepts', 'pool', 'judge']) assert.ok(lines.includes(`skip ${id}`), `${id} is skipped`);
});
