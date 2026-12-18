import assert from 'node:assert/strict';
import { test } from 'node:test';
import { banHits, mergeBans, parseBans } from '../../scripts/judge/bans.mjs';
import { validateCards } from '../../scripts/judge/cards.mjs';
import cliches from '../../scripts/stages/cliches.mjs';
import concepts, { draw } from '../../scripts/stages/concepts.mjs';
import poolStage, { pool, shuffle } from '../../scripts/stages/pool.mjs';
import { readSeats } from '../../scripts/judge/context.mjs';
import { cards, ctl, runWith } from './stubrun.mjs';

const GOOD = { ledger: runWith().json('ledger.json'), mustSay: ['F2', 'F4', 'F7', 'F8', 'F13'], label: 'g1.json' };

test('ban list parsing merges two lists and drops repeats', () => {
  const a = parseBans('# x\n## Ban list\n\n- Padlock\n- Ice block / snowflake freeze\n\n## Next\n- no');
  const b = parseBans('## Ban list\n- padlock!\n- Countdown');
  assert.deepEqual(a, ['Padlock', 'Ice block / snowflake freeze']);
  assert.deepEqual(mergeBans([a, b]), ['Padlock', 'Ice block / snowflake freeze', 'Countdown']);
});

test('ban hits flag a word in the card, and read slash alternatives', () => {
  const bans = ['Padlock', 'Ice block / snowflake freeze', 'Balance scale'];
  assert.deepEqual(banHits({ peak: 'A rusty padlock on the lid' }, bans), ['Padlock']);
  assert.deepEqual(banHits({ peak: 'a block of ice' }, bans), []);
  assert.deepEqual(banHits({ hook: 'an ice block melts' }, bans), ['Ice block / snowflake freeze']);
  assert.deepEqual(banHits({ whyNotCliche: 'not a padlock' }, bans), []);
});

test('the cliche stage makes two tasks and gates on ten bans', () => {
  const run = runWith();
  const stage = cliches();
  const tasks = stage.tasks(run);
  assert.deepEqual(tasks.map((t) => t.out[0]), ['cliches/a.md', 'cliches/b.md']);
  assert.ok(tasks[0].brief.includes(run.path('cliches/a.md')));
  assert.ok(!tasks[0].brief.includes(run.path('cliches/b.md')), 'writer a never sees the path of b');
  assert.deepEqual(stage.gate(run), []);
  run.write('cliches/b.md', '## Ban list\n- one\n- two\n');
  assert.match(stage.gate(run)[0], /at least 10/);
});

test('seat draws are the same on a rerun and differ between runs', () => {
  const a = draw('2026-12-19-delimitation');
  assert.deepEqual(draw('2026-12-19-delimitation'), a);
  const b = draw('2026-12-19-christmas');
  assert.notDeepEqual(a.map((s) => s.persona), b.map((s) => s.persona));
  for (const key of ['persona', 'stimulus', 'constraint']) assert.equal(new Set(a.map((s) => s[key])).size, 4, `${key} is distinct per seat`);
});

test('seat lists are long and varied', () => {
  const s = readSeats();
  assert.ok(s.personas.length >= 30 && s.stimuli.length >= 30 && s.constraints.length >= 30);
  assert.equal(new Set(s.personas).size, s.personas.length);
  assert.deepEqual(s.seats.map((x) => x.id), ['g1', 'g2', 'g3', 'g4']);
  const indian = s.personas.filter((p) => /Mumbai|Delhi|Kolkata|Chennai|Bengaluru|Hyderabad|Ahmedabad|Surat|Jaipur|Kerala|Bihar|Punjab|Assam|Odisha|Goa|Kutch|Kashmir|Lucknow|Varanasi|Tamil|Rajasthan|Marwari|Konkan|Himalayan|Coimbatore|Kumartuli|Chandni|school teacher|station master|grandmother|cricket/i.test(p));
  assert.ok(indian.length >= 25);
});

test('each seat brief holds its own seat and no other seat text', () => {
  const run = runWith();
  const tasks = concepts().tasks(run);
  assert.equal(tasks.length, 4);
  const seats = draw('2026-12-19-test-run');
  tasks.forEach((t, i) => {
    assert.ok(t.brief.includes(seats[i].persona));
    for (const [j, other] of seats.entries()) {
      if (j !== i) assert.ok(!t.brief.includes(other.persona), `seat ${i} must not hold seat ${j}'s persona`);
    }
    assert.ok(t.brief.includes('Padlock'), 'the ban list is inlined');
    assert.ok(t.brief.includes('F13:'), 'the facts are inlined');
    assert.ok(t.brief.includes(run.path(`concepts/g${i + 1}.json`)));
  });
});

test('the concepts gate accepts good cards and gives reasons for bad ones', () => {
  assert.deepEqual(validateCards(cards('a'), GOOD), []);
  const reasons = validateCards(
    [...cards('a').slice(0, 4), { ...cards('a')[4], probability: 0.3, factIds: ['F2'], peak: 'it held for 55 years' }],
    GOOD,
  );
  assert.ok(reasons.some((r) => /probability/.test(r)));
  assert.ok(reasons.some((r) => /must list the must-carry facts/.test(r)));
  assert.ok(reasons.some((r) => /"55" in peak/.test(r)));
  assert.ok(validateCards(cards('a').slice(0, 3), GOOD)[0].includes('needs exactly 5'));
});

test('the concepts gate reads files from the run, and only the files that exist', () => {
  const run = runWith();
  const stage = concepts();
  assert.deepEqual(stage.gate(run), []);
  run.write('concepts/g1.json', '```json\n' + JSON.stringify(cards('a')) + '\n```');
  assert.deepEqual(stage.gate(run), [], 'a fenced file is accepted');
  run.write('concepts/g2.json', '{ nope');
  assert.match(stage.gate(run)[0], /not valid JSON/);
});

test('pooling strips seat and probability, drops repeated loglines, numbers ids from C01', () => {
  const seatCards = ['g1', 'g2', 'g3', 'g4'].map((seat) => ({ seat, cards: cards(seat) }));
  seatCards[1].cards[0].logline = seatCards[0].cards[0].logline;
  const { cards: pooled, key, dropped } = pool(seatCards, 'seed');
  assert.equal(pooled.length, 19);
  assert.equal(dropped.length, 1);
  assert.deepEqual(pooled.map((c) => c.id), Array.from({ length: 19 }, (_, i) => `C${String(i + 1).padStart(2, '0')}`));
  for (const c of pooled) {
    assert.ok(!('probability' in c) && !('seat' in c));
    assert.ok(key[c.id].seat);
  }
  assert.deepEqual(pool(seatCards, 'seed').cards, pooled, 'same seed, same pool');
  assert.notDeepEqual(pool(seatCards, 'other').cards.map((c) => c.title), pooled.map((c) => c.title));
});

test('shuffle keeps every item', () => {
  assert.deepEqual(shuffle([1, 2, 3, 4, 5], 'x').sort(), [1, 2, 3, 4, 5]);
});

test('the pool stage writes pool.json, pool.md and pool-key.json', async () => {
  const run = runWith();
  for (const s of ['g1', 'g2', 'g3', 'g4']) run.write(`concepts/${s}.json`, cards(s));
  await poolStage().run(run, ctl);
  assert.equal(run.json('pool.json').length, 20);
  assert.ok(!/probability|0\.05/.test(run.read('pool.md')));
  assert.equal(Object.keys(run.json('pool-key.json')).length, 20);
  assert.match(run.read('pool.md'), /## C01\. /);
});
