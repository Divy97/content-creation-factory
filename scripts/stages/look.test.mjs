import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { lookReasons, topIds } from './look.mjs';

const fixture = () => JSON.parse(readFileSync(fileURLToPath(new URL('../../test/fixtures/images/look.json', import.meta.url)), 'utf8'));
const IDS = ['C01', 'C02', 'C03'];

test('topIds takes the judge ranking in order', () => {
  assert.deepEqual(topIds({ ranking: [{ id: 'C07' }, { id: 'C02' }, { id: 'C11' }, { id: 'C01' }] }), ['C07', 'C02', 'C11']);
});

test('a full look.json passes', () => {
  assert.deepEqual(lookReasons(fixture(), IDS), []);
});

test('a wrong shape is reported by the shared validator', () => {
  assert.ok(lookReasons({ looks: [] }, IDS).length > 0);
});

test('a thin style and a prompt with quoted words are named', () => {
  const l = fixture();
  l.looks[0].style = 'paper';
  l.looks[1].peak = 'A lectern with a sign that says "free" on it and a crowd standing in front of it today.';
  const r = lookReasons(l, IDS).join('\n');
  assert.match(r, /look C01: style is too thin/);
  assert.match(r, /look C02: peak has quoted words/);
});

test('two cut paper looks are refused', () => {
  const l = fixture();
  l.looks[0].name = 'cut paper';
  l.looks[1].name = 'layered paper cut';
  assert.match(lookReasons(l, IDS).join('\n'), /at most one look may be cut paper/);
});

test('two looks with the same material are refused', () => {
  const l = fixture();
  l.looks[1].style = l.looks[0].style;
  assert.match(lookReasons(l, IDS).join('\n'), /too alike/);
});

test('with a house look, three looks that share its words but differ in setting pass', () => {
  const house = 'small hand-painted resin figurines acting out the story in a miniature diorama, macro photograph';
  const l = fixture();
  const base = 'Small hand-painted resin figurines acting out the story in a miniature diorama, macro photograph with shallow depth of field.';
  l.looks[0].style = `${base} A lime-washed pol workshop, warm side window light, sage walls, tarnished brass, chalky pigments. Not glossy plastic.`;
  l.looks[1].style = `${base} A dark dum kitchen lit by one bare bulb, soot black walls, copper handi, steam, rice grains. Not glossy plastic.`;
  l.looks[2].style = `${base} A rainy riverfront promenade at dusk, cool blue haze, wet stone, sodium street lamps, puddle reflections. Not glossy plastic.`;
  assert.deepEqual(lookReasons(l, IDS, house), []);
  assert.match(lookReasons(l, IDS).join('\n'), /too alike/, 'without the house look the shared words count');
});
