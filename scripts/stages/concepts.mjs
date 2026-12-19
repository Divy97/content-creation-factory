// Four isolated seats each write 5 concept cards. A seat sees the brief, the facts, and the
// ban list, and nothing from the other seats.
import { parseCards, validateCards } from '../judge/cards.mjs';
import { banList, briefVars, bullets, factLines, fill, readPrompt, readSeats, slug } from '../judge/context.mjs';
import { shuffle } from './pool.mjs';

/**
 * Persona, stimulus and constraint for each seat. The run id is the seed, so a rerun draws the
 * same and a different run draws differently. Each seat gets its own item from each list.
 */
export function draw(runId, seats = readSeats()) {
  const picks = {};
  for (const key of ['personas', 'stimuli', 'constraints']) picks[key] = shuffle(seats[key], `${runId}:${key}`);
  return seats.seats.map((seat, i) => ({
    ...seat,
    persona: picks.personas[i],
    stimulus: picks.stimuli[i],
    constraint: picks.constraints[i],
  }));
}

export default () => {
  const seats = readSeats();
  const files = seats.seats.map((s) => `concepts/${s.id}.json`);
  return {
    id: 'concepts',
    kind: 'agent',
    version: 1,
    inputs: () => ['brief.json', 'ledger.json', 'cliches/a.md', 'cliches/b.md'],
    outputs: () => files,
    tasks(run) {
      const brief = run.json('brief.json');
      const ledger = run.json('ledger.json');
      const mustSay = brief.mustSay?.length ? brief.mustSay : ledger.mustSay ?? [];
      const shared = {
        ...briefVars(brief),
        facts: factLines(ledger),
        mustSay: mustSay.length ? mustSay.join(', ') : 'at least one fact',
        bans: bullets(banList(run)),
      };
      return draw(slug(run), seats).map((seat) => ({
        id: `concepts-${seat.id}`,
        brief: fill(readPrompt('seat.md'), {
          ...shared,
          seat: `${seat.id} (${seat.name})`,
          lens: seat.lens,
          devices: seat.devices.join(', '),
          persona: seat.persona,
          stimulus: seat.stimulus,
          constraint: seat.constraint,
          out: run.path(`concepts/${seat.id}.json`),
        }),
        out: [`concepts/${seat.id}.json`],
        tier: 'best',
        web: false,
      }));
    },
    gate(run) {
      const ledger = run.json('ledger.json');
      const brief = run.json('brief.json');
      const mustSay = brief.mustSay?.length ? brief.mustSay : ledger.mustSay ?? [];
      const reasons = [];
      for (const rel of files) {
        if (!run.exists(rel)) continue;
        let cards;
        try {
          cards = parseCards(run.read(rel));
        } catch (e) {
          reasons.push(`${rel} is not valid JSON (${e.message})`);
          continue;
        }
        reasons.push(...validateCards(cards, { ledger, mustSay, label: rel }));
      }
      return reasons;
    },
  };
};
