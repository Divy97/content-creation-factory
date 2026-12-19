// The judge is a script, not a host subagent, so it can run on the other vendor.
// On a Claude host it runs `codex exec`. On a Codex host it runs `claude -p`.
// A call may outlive one `next` budget, so it is a detached child that the next call picks up.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { banHits } from '../judge/bans.mjs';
import { parseCards } from '../judge/cards.mjs';
import { banList, briefVars, bullets, factLines, fill, readPrompt, renderCard } from '../judge/context.mjs';
import { checkCard, describe } from '../judge/facts.mjs';
import { fakeJudge } from '../judge/fake.mjs';
import { judgeArgv, judgePlans } from '../judge/host.mjs';
import * as job from '../judge/job.mjs';
import { finish, renderJudgeMd } from '../judge/result.mjs';
import { judgeSchema } from '../judge/schema.mjs';

const TIMEOUT_MS = () => Number(process.env.FACTORY_JUDGE_TIMEOUT || 900) * 1000;

/** Cards the fact gate kills before the judge sees anything. */
export function splitByFactGate(cards, ledger) {
  const kept = [];
  const codeKills = [];
  for (const c of cards) {
    const problems = describe(checkCard(c, ledger));
    if (problems.length) codeKills.push({ id: c.id, gate: 'true', why: `fact gate: ${problems.join('; ')}` });
    else kept.push(c);
  }
  return { kept, codeKills };
}

export function buildPrompt({ brief, ledger, bans, kept, codeKills }) {
  const mustSay = brief.mustSay?.length ? brief.mustSay.join(', ') : 'none listed';
  const notes = codeKills.length
    ? `The fact gate already removed ${codeKills.map((k) => k.id).join(', ')}. They are not shown.`
    : '';
  const pool = kept
    .map((c) => {
      const hits = banHits(c, bans);
      return renderCard(c, { level: 3, extra: hits.length ? `- Ban list hits (a flag only): ${hits.join('; ')}` : '' });
    })
    .join('\n\n');
  return fill(readPrompt('judge.md'), {
    ...briefVars(brief),
    facts: factLines(ledger),
    mustSay,
    bans: bullets(bans),
    notes,
    pool,
  });
}

const key = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);

async function run(run, ctl) {
  const brief = run.json('brief.json');
  const ledger = run.json('ledger.json');
  const cards = parseCards(run.read('pool.json'));
  const bans = banList(run);
  const { kept, codeKills } = splitByFactGate(cards, ledger);
  for (const k of codeKills) ctl.log(`judge: ${k.id} killed, ${k.why}`);
  if (kept.length < 4) throw new Error(`only ${kept.length} concepts pass the fact gate, and the judge needs at least 4`);
  const prompt = buildPrompt({ brief, ledger, bans, kept, codeKills });

  const write = (judge, fin) => {
    const bansHits = new Map(cards.map((c) => [c.id, banHits(c, bans)]));
    run.write('judge.json', fin.json);
    run.write('judge.md', renderJudgeMd({ json: fin.json, cards, tournament: fin.tournament, notes: fin.notes, bansHits, brief }));
    ctl.log(`judge: ${judge.vendor} ${judge.model}, top three ${fin.json.ranking.slice(0, 3).map((r) => r.id).join(' ')}`);
  };

  if (process.env.FACTORY_FAKE) {
    const judge = { vendor: 'openai', model: 'fake', crossVendor: true };
    return write(judge, finish({ raw: fakeJudge(kept), cards: kept, codeKills, judge }));
  }

  const dir = run.path('judge');
  mkdirSync(dir, { recursive: true });
  const f = (name) => `${dir}/${name}`;
  const jobFile = f('job.json');
  const schemaText = JSON.stringify(judgeSchema);
  run.write('judge/schema.json', schemaText);

  let state = null;
  try {
    state = JSON.parse(readFileSync(jobFile, 'utf8'));
  } catch {
    /* no job yet */
  }
  const id = key(prompt);
  if (state && state.key !== id) {
    if (state.pid) job.kill(state.pid);
    state = null;
  }

  for (;;) {
    if (!state) {
      const plans = judgePlans();
      if (!plans.length) throw new Error('no judge CLI found: install codex or claude, or set FACTORY_HOST');
      state = { key: id, plans, attempt: 0, feedback: '' };
    }
    if (!state.pid) {
      const plan = state.plans[state.attempt];
      const n = state.attempt + 1;
      run.write(`judge/prompt-${n}.md`, prompt + state.feedback);
      const argv = judgeArgv(plan, { schemaFile: f('schema.json'), schemaText, lastFile: f(`last-${n}.json`), dir });
      state.pid = job.start({ argv, stdin: f(`prompt-${n}.md`), out: f(`out-${n}.txt`), err: f(`err-${n}.txt`), exit: f(`exit-${n}.txt`) });
      state.startedAt = Date.now();
      ctl.log(`judge: attempt ${n} on ${plan.cli} ${plan.model}${plan.crossVendor ? '' : ' (same vendor)'}`);
      run.write('judge/job.json', state);
    }
    const n = state.attempt + 1;
    const plan = state.plans[state.attempt];
    const status = await job.wait({ pid: state.pid, exit: f(`exit-${n}.txt`), startedAt: state.startedAt, timeoutMs: TIMEOUT_MS(), deadline: ctl.deadline });
    if (status === 'running') return { more: `judge running on ${plan.cli} (attempt ${n}), call next again` };

    let problem = '';
    let feedback = '';
    if (status === 'timeout') {
      job.kill(state.pid);
      problem = `timed out after ${TIMEOUT_MS() / 1000} s`;
    } else if (status === 'died' || job.exitCode(f(`exit-${n}.txt`)) !== 0) {
      problem = `${plan.cli} exited with code ${job.exitCode(f(`exit-${n}.txt`)) ?? 'unknown'}`;
    } else {
      try {
        const raw = readAnswer(plan, f(`out-${n}.txt`), f(`last-${n}.json`));
        const judge = { vendor: plan.vendor, model: plan.model, crossVendor: plan.crossVendor };
        const fin = finish({ raw, cards: kept, codeKills, judge });
        if (fin.ok) return write(judge, fin);
        problem = fin.error;
        feedback = `\n\n## Your last answer was rejected\n\n${fin.error}. Answer again in full.\n`;
      } catch (e) {
        problem = `the answer was not valid JSON (${e.message})`;
        feedback = `\n\n## Your last answer was rejected\n\nIt was not valid JSON for the schema. Answer again in full.\n`;
      }
    }
    ctl.log(`judge: attempt ${n} failed, ${problem}`);
    if (state.attempt + 1 >= state.plans.length) {
      rmSync(jobFile, { force: true }); // a later retry starts fresh
      throw new Error(`the judge failed ${state.plans.length} times, last: ${problem}. See ${dir}/err-${n}.txt`);
    }
    state = { ...state, attempt: state.attempt + 1, pid: null, feedback };
    run.write('judge/job.json', state);
  }
}

function readAnswer(plan, outFile, lastFile) {
  if (plan.cli === 'codex') return JSON.parse(readFileSync(lastFile, 'utf8'));
  const out = JSON.parse(readFileSync(outFile, 'utf8'));
  if (out.is_error) throw new Error(String(out.result).slice(0, 200));
  return out.structured_output ?? JSON.parse(out.result);
}

export default () => ({
  id: 'judge',
  kind: 'script',
  version: 1,
  inputs: () => ['brief.json', 'ledger.json', 'cliches/a.md', 'cliches/b.md', 'pool.json'],
  outputs: () => ['judge.json', 'judge.md'],
  run,
  gate(run) {
    const j = run.json('judge.json');
    const ids = new Set(parseCards(run.read('pool.json')).map((c) => c.id));
    const top = (j.ranking ?? []).slice(0, 3).map((r) => r.id);
    const reasons = [];
    if ((j.ranking ?? []).length < 3) reasons.push('judge.json needs at least 3 ranked concepts');
    for (const id of top) if (!ids.has(id)) reasons.push(`${id} is ranked but is not in pool.json`);
    if (new Set(top).size !== top.length) reasons.push('the top three must be three different concepts');
    return reasons;
  },
});
