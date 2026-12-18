import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkSources, htmlToText } from '../../scripts/run/sources.mjs';
import { createRun } from '../../scripts/run/store.mjs';

const filler = ' Parliament sits in New Delhi and debates many bills each year.'.repeat(8);
const page = (body) => ({ status: 200, type: 'text/html', text: `<html><body><p>${body}</p>${filler}</body></html>` });

function runWith(facts) {
  const dir = mkdtempSync(join(tmpdir(), 'factory-src-'));
  const run = createRun(dir, { lang: 'en' });
  run.write('ledger.json', { facts, views: [], mustSay: [] });
  return run;
}
const fact = (id, url, quote, numbers = []) => ({ id, claim: 'c', numbers, confidence: 'high', sources: [{ url, quote }] });

test('a page with the quote passes, ignoring quote marks, dashes, and spacing', async () => {
  const run = runWith([fact('F1', 'https://a.example/x', 'The Lok Sabha has 543 elected members.')]);
  const failures = await checkSources(run, { fetchPage: async () => page('The &ldquo;Lok  Sabha&rdquo; has 543 elected members.') });
  assert.deepEqual(failures, []);
  assert.equal(JSON.parse(readFileSync(run.path('sources-check.json'), 'utf8')).results[0].status, 'ok');
});

test('a loaded page without the quote or its numbers fails', async () => {
  const run = runWith([fact('F1', 'https://a.example/x', 'Seats were frozen in 1971.', ['1971'])]);
  const failures = await checkSources(run, { fetchPage: async () => page('Nothing about that here.') });
  assert.equal(failures.length, 1);
  assert.match(failures[0], /F1 source https:\/\/a\.example\/x.*1971/);
});

test('a missing quote passes when every number is on the page', async () => {
  const run = runWith([fact('F1', 'https://a.example/x', 'worded differently', ['1,20,000', '3.5'])]);
  const failures = await checkSources(run, { fetchPage: async () => page('There were 120000 seats and 3.5 crore voters.') });
  assert.deepEqual(failures, []);
});

test('404 fails, while blocked, script-built, offline, and YouTube pages only warn', async () => {
  const run = runWith([
    fact('F1', 'https://a.example/gone', 'q'), fact('F2', 'https://a.example/blocked', 'q'), fact('F3', 'https://a.example/js', 'q'),
    fact('F4', 'https://a.example/down', 'q'), fact('F5', 'https://www.youtube.com/watch?v=abc', 'q'),
  ]);
  const pages = {
    gone: { status: 404, type: 'text/html', text: '' }, blocked: { status: 403, type: 'text/html', text: '' },
    js: { status: 200, type: 'text/html', text: '<div id=app></div>' },
  };
  const failures = await checkSources(run, { fetchPage: async (u) => { const k = new URL(u).pathname.slice(1); if (k === 'down') throw new Error('offline'); return pages[k] ?? page('x'); } });
  assert.equal(failures.length, 1);
  assert.match(failures[0], /F1.*HTTP 404/);
  const statuses = JSON.parse(readFileSync(run.path('sources-check.json'), 'utf8')).results.map((r) => r.status);
  assert.deepEqual(statuses, ['failed', 'warning', 'warning', 'warning', 'warning']);
});

test('htmlToText drops scripts and decodes entities', () => {
  assert.equal(htmlToText('<script>x()</script><b>A &amp; B</b> &#8377;5').trim(), 'A & B ₹5');
});

import { isPrivateAddress as priv } from '../../scripts/run/sources.mjs';
import { test as t2 } from 'node:test';
import assert2 from 'node:assert/strict';
t2('private addresses are refused in every spelling', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '192.168.0.1', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a9fe:a9fe', 'fe80::1', 'fd00::1']) assert2.ok(priv(ip), ip);
  for (const ip of ['8.8.8.8', '93.184.216.34', '2606:4700:4700::1111']) assert2.ok(!priv(ip), ip);
});
