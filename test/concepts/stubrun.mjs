// A tiny Run for tests, shaped like the contract's Run.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

export function stubRun(dir) {
  const path = (rel) => join(dir, rel);
  return {
    dir,
    state: {},
    path,
    read: (rel) => readFileSync(path(rel), 'utf8'),
    json: (rel) => JSON.parse(readFileSync(path(rel), 'utf8')),
    exists: (rel) => existsSync(path(rel)),
    write(rel, data) {
      mkdirSync(dirname(path(rel)), { recursive: true });
      const body = typeof data === 'string' || Buffer.isBuffer(data) ? data : `${JSON.stringify(data, null, 2)}\n`;
      writeFileSync(`${path(rel)}.tmp`, body);
      renameSync(`${path(rel)}.tmp`, path(rel));
    },
  };
}

/** A run folder with a fixture topic copied in. */
export function runWith(topic = 'delimitation', name = '2026-12-19-test-run') {
  const dir = join(mkdtempSync(join(tmpdir(), 'f3-')), name);
  cpSync(join(fixtures, topic), dir, { recursive: true });
  return stubRun(dir);
}

export const ctl = { deadline: Date.now() + 60_000, log() {} };

/** Five valid cards for a seat. Each logline differs by the seed. */
export function cards(seed, extra = {}) {
  const word = ['alpha', 'bravo', 'charlie', 'delta', 'echo'];
  return Array.from({ length: 5 }, (_, i) => ({
    title: `Card ${seed} ${word[i]}`,
    probability: 0.05,
    logline: `A ${seed} story called ${word[i]} about one object that changes`,
    proposition: 'A bigger House keeps the old shares.',
    world: 'One kitchen counter.',
    device: 'A dough ball changes shape.',
    hook: 'A thumb presses the dough.',
    peak: 'The dough tears.',
    end: 'The cold pan.',
    factIds: ['F2', 'F4', 'F7', 'F8', 'F13'],
    whyNotCliche: 'No map.',
    ...extra,
  }));
}
