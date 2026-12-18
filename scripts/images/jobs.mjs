// A small scheduler for image jobs that depend on each other (a layer needs its keyframe).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const sha = (...parts) => createHash('sha256').update(parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join('\u0000')).digest('hex');
export const fileSha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');

/**
 * Runs jobs { id, deps: string[], done: boolean, run: () => Promise } with limited concurrency.
 * Stops starting jobs when the next one would not finish before `deadline`, but always starts
 * at least one, so every call makes progress. Returns { left } and throws the first failure
 * after the running jobs have settled, so their finished work is kept.
 */
export async function runJobs(jobs, { concurrency = 4, deadline = Infinity, estimateMs = 0, log = () => {} } = {}) {
  const done = new Set(jobs.filter((j) => j.done).map((j) => j.id));
  const todo = jobs.filter((j) => !j.done);
  const running = new Map();
  let started = 0;
  let slowest = estimateMs;
  let failure;

  const ready = () => todo.find((j) => !running.has(j.id) && !done.has(j.id) && j.deps.every((d) => done.has(d)));
  const canStart = () => started === 0 || Date.now() + slowest < deadline;

  for (;;) {
    while (!failure && running.size < concurrency && canStart()) {
      const job = ready();
      if (!job) break;
      started++;
      const t0 = Date.now();
      log(`start ${job.id}`);
      running.set(job.id, job.run().then(
        () => { done.add(job.id); slowest = Math.max(slowest, Date.now() - t0); log(`done ${job.id}`); },
        (e) => { failure ??= e; },
      ).finally(() => running.delete(job.id)));
    }
    if (!running.size) break;
    await Promise.race(running.values());
  }
  if (failure) throw failure;
  return { left: todo.filter((j) => !done.has(j.id)).length };
}
