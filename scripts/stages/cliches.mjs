// Two isolated tasks write the obvious version of the topic. Both ban lists feed the concept seats.
import { parseBans } from '../judge/bans.mjs';
import { briefVars, fill, readPrompt } from '../judge/context.mjs';

const WRITERS = ['a', 'b'];

/** @type {() => import('../run/stages.mjs').Stage} */
export default () => ({
  id: 'cliches',
  kind: 'agent',
  version: 1,
  inputs: () => ['brief.json'],
  outputs: () => WRITERS.map((w) => `cliches/${w}.md`),
  tasks(run) {
    const vars = briefVars(run.json('brief.json'));
    return WRITERS.map((w) => ({
      id: `cliches-${w}`,
      brief: fill(readPrompt('cliche.md'), { ...vars, out: run.path(`cliches/${w}.md`) }),
      out: [`cliches/${w}.md`],
      tier: 'strong',
      web: false,
    }));
  },
  gate(run) {
    const reasons = [];
    for (const w of WRITERS) {
      const rel = `cliches/${w}.md`;
      if (!run.exists(rel)) continue;
      const bans = parseBans(run.read(rel));
      if (bans.length < 10) reasons.push(`${rel} needs a "## Ban list" heading with at least 10 bullet items, and it has ${bans.length}`);
    }
    return reasons;
  },
});
