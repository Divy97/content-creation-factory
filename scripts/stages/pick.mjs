// The checkpoint: the user picks one of the judge's top three.
import { parseCards } from '../judge/cards.mjs';

const exists = (run, rel) => run.exists(rel);

export default () => ({
  id: 'pick',
  kind: 'checkpoint',
  version: 1,
  inputs: () => ['judge.json'],
  outputs: () => ['pick.json'],
  gate(run) {
    const id = run.json('pick.json').conceptId;
    const top = run.json('judge.json').ranking.slice(0, 3).map((r) => r.id);
    return top.includes(id) ? [] : [`pick.json names ${id}, and it must be one of ${top.join(', ')}`];
  },
  ask(run) {
    const top = run.json('judge.json').ranking.slice(0, 3).map((r) => r.id);
    if (exists(run, 'pick.json') && top.includes(run.json('pick.json').conceptId)) return null;
    const cards = new Map(parseCards(run.read('pool.json')).map((c) => [c.id, c]));
    const judge = run.json('judge.json');
    const lines = top.map((id) => `- ${id}. ${cards.get(id)?.title}: ${cards.get(id)?.logline}`);
    const message = [
      judge.judge.crossVendor ? '' : 'The judge was the same vendor as this host, so treat the ranking as weaker.',
      `The judge's verdict is "${judge.verdict}". ${judge.missing}`,
      'Top three:',
      ...lines,
      `Pick one with /factory:pick <id>, for example /factory:pick ${top[0]}. If none is right, say what is missing.`,
    ].filter(Boolean).join('\n');
    const show = ['frames/peaks.jpg', 'judge.md'].filter((f) => exists(run, f)).map((f) => run.path(f));
    return { message, show };
  },
});
