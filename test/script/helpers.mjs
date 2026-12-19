import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRun } from '../../scripts/run/store.mjs';

const read = (rel) => JSON.parse(readFileSync(new URL(`../fixtures/${rel}`, import.meta.url), 'utf8'));
export const fixture = { brief: () => read('script/brief.json'), ledger: () => read('script/ledger.json'), script: () => read('script/script.json'), story: () => read('script/story.json') };

/** A fresh run folder holding the brief, the ledger, and a good script. A file passed as null is left out. */
export function newRun(files = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'factory-f5-'));
  createRun(dir, { lang: 'en' });
  const all = { 'brief.json': fixture.brief(), 'ledger.json': fixture.ledger(), 'script.json': fixture.script(), ...files };
  for (const [rel, data] of Object.entries(all)) if (data !== null) writeFileSync(join(dir, rel), JSON.stringify(data));
  return dir;
}

export const clone = (x) => structuredClone(x);
