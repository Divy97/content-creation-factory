import { mkdirSync, readdirSync } from 'node:fs';
import { dirname, isAbsolute } from 'node:path';
import { Busy, hashInputs, moveToStale, openRun, withRun } from './store.mjs';
import { NotBuilt, stagesFor as defaultStagesFor } from './stages.mjs';

const MAX_ATTEMPTS = 3;
const stderr = (s) => console.error(s);

const failed = (stage, errors, help) => ({ status: 'failed', stage, errors, help });
const abs = (run, p) => (isAbsolute(p) ? p : run.path(p));

/**
 * Advances the run until it needs someone and returns the one result object `next` prints.
 * Per stage: skip when done, else tasks -> ask -> run -> outputs -> gate.
 */
export async function next(dir, { budget = 540, retry = false, log = stderr, stagesFor = defaultStagesFor } = {}) {
  try {
    return await withRun(dir, (run) => advance(run, stagesFor(run), { deadline: Date.now() + budget * 1000, retry, log }));
  } catch (e) {
    if (e instanceof Busy) return failed(null, [e.message], 'Wait for the other command to finish, then call next again.');
    throw e;
  }
}

async function advance(run, stages, { deadline, retry, log }) {
  const order = stages.map((s) => s.id);
  let ran = 0;
  for (const d of stages) {
    try {
      const stage = await d.load();
      const hash = hashInputs(run, stage);
      if (isDone(run, stage, run.state.stages[d.id], hash)) { log(`skip ${d.id}`); continue; }
      if (ran > 0 && Date.now() >= deadline) {
        return { status: 'again', stage: d.id, progress: `${ran} stage(s) finished in this call, ${d.id} is next` };
      }
      const t0 = Date.now();
      const out = await work(run, d.id, stage, hash, { deadline, retry, log });
      const rec = run.state.stages[d.id];
      rec.ms = (rec.ms ?? 0) + Date.now() - t0;
      if (rec.done) dropClaimedLater(run, order, d.id);
      run.save();
      if (out) return out;
      ran++;
    } catch (e) {
      if (e instanceof NotBuilt) return failed(d.id, [], `stage ${d.id} is not built yet`);
      if (run.state.stages[d.id]) { run.state.stages[d.id].failed = [e.message]; run.save(); }
      return failed(d.id, [e.message], 'The stage threw. Fix the cause and call next again.');
    }
  }
  const outDir = run.path('out');
  const outputs = run.exists('out') ? readdirSync(outDir).sort().map((f) => run.path(`out/${f}`)) : [];
  return { status: 'done', outputs };
}

const isDone = (run, stage, rec, hash) =>
  rec?.done && rec.hash === hash && stage.outputs(run).every((o) => run.exists(o));

// Returns a result to hand back to the host, or null when the stage finished.
async function work(run, id, stage, hash, { deadline, retry, log }) {
  let rec = run.state.stages[id];
  if (rec && rec.hash !== hash) {
    moveToStale(run, [...new Set([...(rec.outputs ?? []), ...stage.outputs(run)])]);
    rec = undefined;
  }
  rec ??= { hash, attempts: 0, startedAt: new Date().toISOString() };
  rec.done = false;
  if (retry) rec.attempts = 0;
  run.state.stages[id] = rec;
  log(`run ${id}`);

  for (;;) {
    const todo = (stage.tasks?.(run) ?? []).filter((t) => !t.out.every((o) => run.exists(o)));
    if (todo.length) return issue(run, id, todo, rec);

    const ask = stage.ask?.(run);
    if (ask) return { status: 'checkpoint', stage: id, message: ask.message, show: ask.show.map((p) => abs(run, p)) };

    const more = (await stage.run?.(run, { deadline, log }))?.more;
    if (more) return { status: 'again', stage: id, progress: more };

    const missing = stage.outputs(run).filter((o) => !run.exists(o));
    const reasons = missing.length ? missing.map((o) => `missing output ${o}`) : await (stage.gate?.(run) ?? []);
    if (!reasons.length) {
      Object.assign(rec, { done: true, doneAt: new Date().toISOString(), outputs: stage.outputs(run) });
      delete rec.failed;
      delete rec.retry;
      return null;
    }

    rec.failed = reasons;
    if (!stage.tasks) return failed(id, reasons, `Stage ${id} failed. Fix the cause and call next again.`);
    if (++rec.attempts >= MAX_ATTEMPTS) {
      return failed(id, reasons, `${id} failed ${MAX_ATTEMPTS} attempts. Edit ${stage.outputs(run).join(', ')} by hand and call next again, or call next --retry for ${MAX_ATTEMPTS} more attempts.`);
    }
    rec.retry = { reasons, saved: moveToStale(run, stage.outputs(run)) };
    run.save();
  }
}

function issue(run, id, todo, rec) {
  const tasks = todo.map((t) => {
    const prompt = `prompts/${id.replace(/:/g, '-')}/${t.id}.md`;
    run.write(prompt, promptText(run, t, rec.retry));
    // An agent may write with a plain shell redirect, which does not create folders.
    for (const o of t.out) mkdirSync(dirname(run.path(o)), { recursive: true });
    return { id: t.id, prompt: run.path(prompt), out: t.out.map((o) => run.path(o)), tier: t.tier ?? 'strong', web: t.web ?? false };
  });
  run.save();
  return { status: 'tasks', stage: id, tasks, parallel: tasks.length > 1 };
}

function promptText(run, task, retry) {
  const files = task.out.map((o) => `- ${run.path(o)}`).join('\n');
  const again = retry && task.retry !== false
    ? `\n## Your last attempt failed these checks\n\n${retry.reasons.map((r) => `- ${r}`).join('\n')}\n\n` +
      `Your previous files are saved under ${run.path('.stale')} (${retry.saved.join(', ') || 'none'}). Fix every reason above and write the files again.\n`
    : '';
  return `${task.brief.trim()}\n${again}\n## Files to write\n\n${files}\n\nWriting these files is your last action. Do not edit any other file in the run. Reply with one line.\n`;
}

// A later stage that claims a file this stage just rewrote is no longer done.
function dropClaimedLater(run, order, id) {
  const mine = new Set(run.state.stages[id].outputs);
  for (const later of order.slice(order.indexOf(id) + 1)) {
    if (run.state.stages[later]?.outputs?.some((o) => mine.has(o))) delete run.state.stages[later];
  }
}

/** One entry per stage for `status`. Read-only. */
export async function report(dir, { stagesFor = defaultStagesFor } = {}) {
  const run = openRun(dir);
  const rows = [];
  for (const d of stagesFor(run)) {
    const rec = run.state.stages[d.id];
    let state = 'pending';
    let note = '';
    try {
      const stage = await d.load();
      const hash = hashInputs(run, stage);
      if (isDone(run, stage, rec, hash)) state = 'done';
      else if (rec?.failed) [state, note] = ['failed', rec.failed.join('; ')];
      else if (rec?.done) [state, note] = ['stale', rec.hash === hash ? 'an output is missing' : 'inputs changed'];
    } catch (e) {
      note = e instanceof NotBuilt ? 'not built yet' : e.message;
    }
    rows.push({ id: d.id, state, note, ms: rec?.ms });
  }
  return rows;
}
