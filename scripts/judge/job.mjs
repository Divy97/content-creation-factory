// A judge call can outlive one `next` budget, so it runs as a detached child.
// A later `next` finds it again through its job file, so nothing is lost when the runner exits.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs';

// The shell creates the exit file before it writes the code, so an empty file is not done yet.
const finished = (exit) => existsSync(exit) && statSync(exit).size > 0;

export const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** Starts argv with stdin from a file. Output and the exit code land in files. */
export function start({ argv, stdin, out, err, exit }) {
  for (const f of [out, err, exit]) rmSync(f, { force: true });
  const child = spawn(
    'sh',
    ['-c', '"$@" <"$JOB_IN" >"$JOB_OUT" 2>"$JOB_ERR"; echo $? >"$JOB_EXIT"', 'sh', ...argv],
    { detached: true, stdio: 'ignore', env: { ...process.env, JOB_IN: stdin, JOB_OUT: out, JOB_ERR: err, JOB_EXIT: exit } },
  );
  child.on('error', () => {});
  child.unref();
  return child.pid;
}

/** Waits until the job exits, the time limit passes, or the stage deadline comes. */
export async function wait({ pid, exit, startedAt, timeoutMs, deadline }) {
  const stopAt = Math.min(startedAt + timeoutMs, Number.isFinite(deadline) ? deadline : Infinity);
  while (!finished(exit) && alive(pid) && Date.now() < stopAt) await new Promise((r) => setTimeout(r, 500));
  if (finished(exit)) return 'exited';
  if (!alive(pid)) return 'died';
  return Date.now() - startedAt >= timeoutMs ? 'timeout' : 'running';
}

export function kill(pid) {
  for (const target of [-pid, pid]) {
    try {
      process.kill(target, 'SIGKILL');
    } catch {
      /* already gone */
    }
  }
}

export const exitCode = (exit) => (finished(exit) ? Number(readFileSync(exit, 'utf8').trim()) : null);
