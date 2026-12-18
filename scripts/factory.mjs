#!/usr/bin/env node
// The only entry point. Skills call this and never call a stage directly. See docs/contract.md.
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { next, report } from './run/runner.mjs';
import { Busy, createRun, withRun } from './run/store.mjs';

const BOOLEAN_FLAGS = new Set(['retry', 'json']);

function parse(argv) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const name = a.slice(2);
    flags[name] = BOOLEAN_FLAGS.has(name) ? true : argv[++i];
  }
  return { pos, flags };
}

const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const slugOf = (text) => text.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '') || 'run';

function newRun(input, { lang = 'en', runs = './runs' }) {
  if (!input?.trim()) throw new Error('usage: factory.mjs new "<topic, URL, or summary>" [--lang en] [--runs <dir>]');
  if (!/^[a-z]{2,3}$/.test(lang)) throw new Error(`--lang must be a language code such as en, found "${lang}"`);
  const base = `${localDate()}-${slugOf(input)}`;
  let dir = resolve(runs, base);
  for (let n = 2; existsSync(dir); n++) dir = resolve(runs, `${base}-${n}`);
  const run = createRun(dir, { created: new Date().toISOString(), lang });
  run.write('input.md', input.trim() + '\n');
  return { run: dir };
}

// pick, fix and lang belong to other PRs. Each exports default async (run, args) => result.
async function viaModule(name, dir, args) {
  const file = fileURLToPath(new URL(`./run/${name}.mjs`, import.meta.url));
  if (!existsSync(file)) return { error: `${name} is not built yet` };
  const mod = await import(file);
  return withRun(dir, (run) => mod.default(run, args));
}

function statusText(rows) {
  const width = Math.max(...rows.map((r) => r.id.length));
  return rows.map((r) => `${r.state.padEnd(8)} ${r.id.padEnd(width)}  ${r.note}`.trimEnd()).join('\n');
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  const { pos, flags } = parse(rest);
  const need = (n, usage) => { if (pos.length < n) throw new Error(`usage: factory.mjs ${usage}`); };

  switch (cmd) {
    case 'new':
      return newRun(pos[0], flags);
    case 'next':
      need(1, 'next <run> [--budget 540] [--retry]');
      return next(resolve(pos[0]), { budget: Number(flags.budget ?? 540), retry: !!flags.retry });
    case 'status': {
      need(1, 'status <run> [--json]');
      const rows = await report(resolve(pos[0]));
      return flags.json ? { stages: rows } : { text: statusText(rows) };
    }
    case 'pick':
      need(2, 'pick <run> <concept id>');
      return viaModule('pick', resolve(pos[0]), pos.slice(1));
    case 'fix':
      need(3, 'fix <run> <m:ss or seconds> "<instruction>"');
      return viaModule('fix', resolve(pos[0]), pos.slice(1));
    case 'lang':
      need(2, 'lang <run> <hi or gu>');
      return viaModule('lang', resolve(pos[0]), pos.slice(1));
    default:
      throw new Error('usage: factory.mjs <new|next|status|pick|fix|lang> ...');
  }
}

try {
  const argv = process.argv.slice(2);
  const result = await main(argv);
  if (result.text !== undefined) console.log(result.text);
  else console.log(JSON.stringify(result));
  process.exitCode = result.error || result.status === 'failed' ? 1 : 0;
} catch (e) {
  const message = e instanceof Busy ? `${e.message}. Wait for it to finish, then try again.` : e.message;
  console.log(JSON.stringify({ error: message }));
  process.exitCode = 1;
}
