// Pools the seats' cards: no seat, no probability, a seeded shuffle, ids C01 to C20.
import { createHash } from 'node:crypto';
import { norm, parseCards } from '../judge/cards.mjs';
import { readSeats, renderCard, slug } from '../judge/context.mjs';

/** Small seeded generator, so a rerun on the same run id gives the same order. */
function rng(seed) {
  let a = createHash('sha256').update(String(seed)).digest().readUInt32LE(0);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, seed) {
  const out = [...list];
  const next = rng(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const KEEP = ['title', 'logline', 'proposition', 'world', 'device', 'hook', 'peak', 'end', 'factIds', 'whyNotCliche'];

/**
 * @param {{ seat: string, cards: object[] }[]} seatCards
 * @returns {{ cards: object[], key: object, dropped: string[] }}
 */
export function pool(seatCards, seed) {
  const seen = new Set();
  const dropped = [];
  const all = [];
  for (const { seat, cards } of seatCards) {
    cards.forEach((c, i) => {
      const k = norm(c.logline);
      if (seen.has(k)) return dropped.push(`${seat} card ${i + 1} "${c.title}" repeats an earlier logline`);
      seen.add(k);
      all.push({ seat, i, card: Object.fromEntries(KEEP.map((f) => [f, c[f]])) });
    });
  }
  const cards = [];
  const key = {};
  shuffle(all, seed).forEach((x, n) => {
    const id = `C${String(n + 1).padStart(2, '0')}`;
    cards.push({ id, ...x.card });
    key[id] = { seat: x.seat, card: x.i + 1 };
  });
  return { cards, key, dropped };
}

export default () => {
  const files = readSeats().seats.map((s) => `concepts/${s.id}.json`);
  return {
    id: 'pool',
    kind: 'script',
    version: 1,
    inputs: () => files,
    outputs: () => ['pool.json', 'pool.md', 'pool-key.json'],
    async run(run, ctl) {
      const seatCards = files.map((f) => ({ seat: f.replace(/^concepts\/|\.json$/g, ''), cards: parseCards(run.read(f)) }));
      const { cards, key, dropped } = pool(seatCards, slug(run));
      for (const d of dropped) ctl.log(`pool: dropped, ${d}`);
      run.write('pool.json', cards);
      run.write('pool-key.json', key);
      const md = [`# Pooled concepts`, '', `${cards.length} anonymous cards, in shuffled order.`, '', ...cards.map((c) => `${renderCard(c)}\n`)];
      run.write('pool.md', md.join('\n'));
    },
  };
};
