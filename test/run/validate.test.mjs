import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as v from '../../scripts/run/validate.mjs';

const fx = (name) => JSON.parse(readFileSync(new URL(`../fixtures/run/${name}.json`, import.meta.url), 'utf8'));
const clone = (x) => structuredClone(x);
const good = { brief: fx('brief'), ledger: fx('ledger'), script: fx('script'), timing: fx('timing'), shots: fx('shots'),
  concepts: fx('concepts-g1'), judge: fx('judge'), look: fx('look'), pick: fx('pick'), style: fx('style'), critique: fx('critique') };
const conceptIds = ['C01', 'C02', 'C03', 'C04'];

// Each case mutates a copy of a good fixture and expects one reason that matches.
function mutations(name, run, cases) {
  test(`${name}: the good fixture passes`, () => assert.deepEqual(run(clone(good[name === 'concepts' ? 'concepts' : name])), []));
  for (const [label, mutate, expected] of cases) {
    test(`${name}: ${label}`, () => {
      const data = clone(good[name]);
      const out = mutate(data) ?? data;
      const reasons = run(out);
      assert.ok(reasons.some((r) => expected.test(r)), `expected ${expected}, got ${JSON.stringify(reasons)}`);
    });
  }
}

mutations('brief', v.brief, [
  ['empty proposition', (b) => { b.proposition = ' '; }, /brief\.proposition: expected a non-empty/],
  ['two sentences', (b) => { b.proposition = 'One thing. Another thing.'; }, /proposition: must be one sentence/],
  ['too long', (b) => { b.proposition = 'x'.repeat(300); }, /too long/],
  ['bad lang', (b) => { b.lang = 'English'; }, /brief\.lang/],
  ['seconds out of range', (b) => { b.seconds = 130; }, /brief\.seconds/],
  ['seconds under the floor', (b) => { b.seconds = 20; }, /brief\.seconds/],
  ['bad url', (b) => { b.sourceUrls = ['not a url']; }, /sourceUrls\[0\]/],
  ['not an object', () => [], /brief: expected an object/],
]);

test('brief: seconds is a guide from 30 to 120', () => {
  for (const seconds of [30, 75, 120]) assert.deepEqual(v.brief({ ...clone(good.brief), seconds }), [], String(seconds));
  for (const seconds of [29, 121]) assert.ok(v.brief({ ...clone(good.brief), seconds }).some((r) => /brief\.seconds/.test(r)), String(seconds));
});

mutations('ledger', v.ledger, [
  ['bad fact id', (l) => { l.facts[0].id = 'fact1'; }, /facts\[0\]\.id/],
  ['duplicate fact id', (l) => { l.facts[1].id = 'F1'; }, /duplicate id "F1"/],
  ['no sources', (l) => { l.facts[2].sources = []; }, /facts\[2\]\.sources: expected 1 to/],
  ['source without quote', (l) => { l.facts[2].sources[0].quote = ''; }, /facts\[2\]\.sources\[0\]\.quote/],
  ['source with bad url', (l) => { l.facts[2].sources[0].url = 'example'; }, /facts\[2\]\.sources\[0\]\.url/],
  ['unknown confidence', (l) => { l.facts[0].confidence = 'low'; }, /confidence/],
  ['numbers not strings', (l) => { l.facts[0].numbers = [543]; }, /numbers\[0\]/],
  ['mustSay too short', (l) => { l.mustSay = ['F1']; }, /mustSay: expected 3 to 5/],
  ['mustSay unknown id', (l) => { l.mustSay = ['F1', 'F2', 'F99']; }, /mustSay\[2\]: unknown fact id "F99"/],
  ['mustSay repeated', (l) => { l.mustSay = ['F1', 'F1', 'F2']; }, /repeated id/],
  ['view without url', (l) => { l.views[0].url = ''; }, /views\[0\]\.url/],
]);

mutations('concepts', (c) => v.concepts(c, { ledger: good.ledger }), [
  ['wrong count', (c) => c.slice(1), /concepts: expected 5 to 5 items, found 4/],
  ['missing hook', (c) => { c[0].hook = ''; }, /\[0\]\.hook/],
  ['probability above one', (c) => { c[1].probability = 1.5; }, /\[1\]\.probability/],
  ['unknown fact id', (c) => { c[2].factIds = ['F99']; }, /\[2\]\.factIds\[0\]: unknown fact id "F99"/],
  ['empty fact ids', (c) => { c[2].factIds = []; }, /\[2\]\.factIds/],
]);

test('concepts: pool ids are required and unique when asked', () => {
  const pool = Array.from({ length: 2 }, (_, i) => ({ ...clone(good.concepts[0]), id: `C0${i + 1}` }));
  assert.deepEqual(v.concepts(pool, { count: 2, ids: true }), []);
  pool[1].id = 'C01';
  assert.match(v.concepts(pool, { count: 2, ids: true })[0], /duplicate id "C01"/);
  delete pool[1].id;
  assert.match(v.concepts(pool, { count: 2, ids: true })[0], /\[1\]\.id/);
});

mutations('judge', (j) => v.judge(j, { ids: conceptIds }), [
  ['unknown vendor', (j) => { j.judge.vendor = 'meta'; }, /judge\.vendor/],
  ['crossVendor not boolean', (j) => { j.judge.crossVendor = 'yes'; }, /crossVendor/],
  ['ranking too short', (j) => { j.ranking.pop(); }, /ranking: expected 3 to/],
  ['ranking unknown id', (j) => { j.ranking[0].id = 'C99'; }, /ranking\[0\]\.id: unknown concept id "C99"/],
  ['ranking repeats an id', (j) => { j.ranking[1].id = 'C01'; }, /ranking\[1\]\.id: duplicate/],
  ['unknown kill gate', (j) => { j.kills[0].gate = 'boring'; }, /kills\[0\]\.gate/],
  ['unknown verdict', (j) => { j.verdict = 'great'; }, /verdict/],
  ['missing not a string', (j) => { delete j.missing; }, /missing/],
]);

mutations('look', (l) => v.look(l, { ids: conceptIds }), [
  ['two looks only', (l) => { l.looks.pop(); }, /looks: expected 3 to 3/],
  ['bad palette colour', (l) => { l.looks[0].palette[0] = 'navy'; }, /looks\[0\]\.palette\[0\]/],
  ['unknown concept', (l) => { l.looks[1].conceptId = 'C77'; }, /looks\[1\]\.conceptId: unknown concept id/],
  ['two looks for one concept', (l) => { l.looks[1].conceptId = 'C01'; }, /two looks for one concept/],
  ['missing font', (l) => { l.looks[2].font = ''; }, /looks\[2\]\.font/],
]);

mutations('pick', (p) => v.pick(p, { ids: conceptIds }), [
  ['unknown concept', (p) => { p.conceptId = 'C77'; }, /unknown concept id/],
  ['missing concept', (p) => { delete p.conceptId; }, /conceptId/],
]);

mutations('style', (s) => v.style(s, { ids: conceptIds }), [
  ['missing ref', (s) => { s.ref = ''; }, /style\.ref/],
  ['bad palette', (s) => { s.palette = ['#fff']; }, /style\.palette/],
]);

mutations('script', (s) => v.script(s, { ledger: good.ledger }), [
  ['no lines', (s) => { s.lines = []; }, /lines: expected 1 to/],
  ['duplicate line id', (s) => { s.lines[1].id = 'l1'; }, /lines\[1\]\.id: duplicate/],
  ['bad line id', (s) => { s.lines[1].id = 'second'; }, /lines\[1\]\.id/],
  ['unknown fact', (s) => { s.lines[0].factIds = ['F42']; }, /lines\[0\]\.factIds\[0\]: unknown fact id "F42"/],
  ['empty text', (s) => { s.lines[2].text = ''; }, /lines\[2\]\.text/],
  ['no caption', (s) => { s.caption = ''; }, /script\.caption/],
]);

mutations('timing', (t) => v.timing(t, good.script), [
  ['line ids differ from the script', (t) => { t.lines[2].id = 'l9'; }, /lines: ids differ/],
  ['line ends before it starts', (t) => { t.lines[0].end = 0.1; }, /lines\[0\]: ends/],
  ['lines overlap', (t) => { t.lines[1].start = 3; }, /lines\[1\]\.start: 3 overlaps/],
  ['word out of order', (t) => { t.lines[0].words[3].s = 0.2; }, /words\[3\]: times/],
  ['non-finite time', (t) => { t.lines[0].words[0].e = 'soon'; }, /words\[0\]\.e/],
  ['total shorter than the lines', (t) => { t.seconds = 5; }, /seconds: 5 is shorter/],
]);

mutations('critique', (c) => v.critique(c, { shots: ['s01', 's02', 's03'] }), [
  ['unknown shot', (c) => { c.notes[0].shot = 's09'; }, /notes\[0\]\.shot: unknown shot id "s09"/],
  ['no change', (c) => { c.notes[0].change = ''; }, /notes\[0\]\.change/],
  ['notes not a list', (c) => { c.notes = {}; }, /notes: expected a list/],
]);

const shotsRun = (s) => v.shots(s, good.script, good.timing);
const shot = (d, id) => d.shots.find((s) => s.id === id);

mutations('shots', shotsRun, [
  ['a line is in no shot', (d) => { d.shots.pop(); }, /script: line "l3" is not in any shot/],
  ['a line is in two shots', (d) => { shot(d, 's02').lines.push('l1'); }, /s02\.lines\[1\]: line "l1" is already in s01/],
  ['unknown line in a shot', (d) => { shot(d, 's02').lines = ['l9']; }, /s02\.lines\[0\]: unknown line "l9"/],
  ['lines out of order', (d) => { d.shots.reverse(); }, /comes after/],
  ['shot without lines', (d) => { shot(d, 's02').lines = []; }, /s02\.lines: expected 1 to/],
  ['duplicate shot id', (d) => { d.shots[1].id = 's01'; }, /duplicate shot id "s01"/],
  ['unknown technique', (d) => { shot(d, 's01').technique = 'morph'; }, /s01\.technique: unknown value "morph"/],
  ['anchor line unknown', (d) => { shot(d, 's03').labels[0].at.line = 'l9'; }, /s03\.labels\[0\]\.at\.line: unknown line "l9"/],
  ['anchor line in another shot', (d) => { shot(d, 's03').labels[0].at.line = 'l1'; }, /s03\.labels\[0\]\.at\.line: line "l1" is not in this shot/],
  ['anchor word past the line', (d) => { shot(d, 's03').labels[0].at = { line: 'l3', word: 12 }; }, /s03\.labels\[0\]\.at\.word: line "l3" has 12 words/],
  ['anchor with word and frac', (d) => { shot(d, 's03').labels[0].at = { line: 'l3', word: 1, frac: 0.2 }; }, /exactly one of word or frac/],
  ['anchor frac above one', (d) => { shot(d, 's03').labels[0].at = { line: 'l3', frac: 1.2 }; }, /at\.frac/],
  ['anchor offset not a number', (d) => { shot(d, 's01').sfx[0].at.offset = 'late'; }, /s01\.sfx\[0\]\.at\.offset/],
  ['label overlaps the caption band', (d) => { shot(d, 's03').labels[1].y = 1300; }, /s03\.labels\[1\]: box y 1300 to \d+ overlaps the caption band/],
  ['label starts inside the caption band', (d) => { shot(d, 's03').labels[0].y = 1450; }, /s03\.labels\[0\]: box y 1450 .* overlaps the caption band/],
  ['label past the right edge', (d) => { shot(d, 's03').labels[0].x = 500; }, /s03\.labels\[0\]: box runs past the canvas edge/],
  ['label past the bottom', (d) => { shot(d, 's03').labels[0].y = 1850; }, /past the canvas bottom/],
  ['label with an unknown style', (d) => { shot(d, 's03').labels[0].style = 'banner'; }, /labels\[0\]\.style: unknown value "banner"/],
  ['label y not finite', (d) => { shot(d, 's03').labels[0].y = null; }, /s03\.labels\[0\]\.y/],
  ['duplicate label id', (d) => { shot(d, 's03').labels[1].id = 'n1'; }, /s03\.labels\[1\]\.id: duplicate id "n1"/],
  ['layers shot with no layers', (d) => { shot(d, 's01').layers = []; }, /s01\.layers: a layers shot needs 1 to 4 layers, found 0/],
  ['layers shot with five layers', (d) => { const s = shot(d, 's01'); s.layers = [1, 2, 3, 4, 5].map((i) => ({ ...s.layers[0], id: `x${i}` })); }, /found 5/],
  ['duplicate layer id', (d) => { const s = shot(d, 's01'); s.layers.push({ ...s.layers[0] }); }, /s01\.layers\[1\]\.id: duplicate id "dial"/],
  ['stopmotion with four poses', (d) => { shot(d, 's02').poses.pop(); }, /s02\.poses: a stopmotion shot needs 5 to 12 poses, found 4/],
  ['stopmotion with thirteen poses', (d) => { const s = shot(d, 's02'); s.poses = Array.from({ length: 13 }, (_, i) => ({ ...s.poses[0], id: `q${i}` })); }, /found 13/],
  ['data shot without labels', (d) => { shot(d, 's03').labels = []; }, /s03\.labels: a data shot needs at least one label/],
  ['layers shot without a key', (d) => { delete shot(d, 's01').key; }, /s01\.key/],
  ['unknown key', (d) => { shot(d, 's02').key = 'blue'; }, /s02\.key: unknown value "blue"/],
  ['unknown enter type', (d) => { shot(d, 's01').layers[0].enter.type = 'spin'; }, /enter\.type: unknown value "spin"/],
  ['unknown idle', (d) => { shot(d, 's01').layers[0].idle = 'dance'; }, /idle/],
  ['layer depth out of range', (d) => { shot(d, 's01').layers[0].depth = 2; }, /layers\[0\]\.depth/],
  ['move value not finite', (d) => { shot(d, 's01').layers[0].moves[0].x = Infinity; }, /moves\[0\]\.x/],
  ['camera zoom below one', (d) => { shot(d, 's01').camera[0].zoom = 0.8; }, /camera\[0\]\.zoom/],
  ['unknown light type', (d) => { shot(d, 's01').lights[0].type = 'laser'; }, /lights\[0\]\.type: unknown value "laser"/],
  ['light colour not hex', (d) => { shot(d, 's01').lights[0].color = 'gold'; }, /lights\[0\]\.color/],
  ['unknown particle type', (d) => { shot(d, 's01').particles[0].type = 'rain'; }, /particles\[0\]\.type/],
  ['particle count fractional', (d) => { shot(d, 's01').particles[0].count = 2.5; }, /particles\[0\]\.count/],
  ['unknown transition', (d) => { shot(d, 's01').transition = 'wipe'; }, /transition: unknown value "wipe"/],
  ['direction field missing', (d) => { delete shot(d, 's01').direction.sound; }, /s01\.direction\.sound/],
  ['scene empty', (d) => { shot(d, 's01').scene = ''; }, /s01\.scene/],
  ['shake strength not a number', (d) => { shot(d, 's01').shake[0].strength = NaN; }, /shake\[0\]\.strength/],
  ['not a shots object', () => ({ shots: [] }), /at least one shot/],
]);

test('shots: word indexes use script text when timing is absent', () => {
  const d = clone(good.shots);
  assert.deepEqual(v.shots(d, good.script), []);
  shot(d, 's03').labels[0].at = { line: 'l3', word: 12 };
  assert.match(v.shots(d, good.script)[0], /has 12 words/);
});

test('shots: a label may sit just under the caption band', () => {
  const d = clone(good.shots);
  shot(d, 's03').labels[0].y = 1500;
  assert.deepEqual(v.shots(d, good.script, good.timing), []);
});
