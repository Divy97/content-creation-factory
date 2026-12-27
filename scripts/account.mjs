#!/usr/bin/env node
// The creator's account name, shown under "Follow for more" at the end of a video. Optional, and not a secret.
// node account.mjs            prints it
// node account.mjs <name>     saves it
// node account.mjs --clear    removes it
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { keysDir } from './keys.mjs';

const settingsFile = () => join(keysDir(), 'settings.json');
/** Where a run keeps its copy, so a later change of the setting never alters a finished video. */
export const RUN_ACCOUNT = 'account.json';

/** "@Name", "name" or a profile link, as a bare account name. Throws on anything else. */
export function cleanAccount(text) {
  const name = String(text ?? '').trim()
    .replace(/^(https?:\/\/)?(www\.|m\.)?(instagram\.com|youtube\.com)\//i, '')
    .replace(/[/?#].*$/, '')
    .replace(/^@/, '');
  if (!/^[A-Za-z0-9._-]{1,30}$/.test(name)) throw new Error('an account name has 1 to 30 letters, digits, dots, dashes or underscores, for example @mychannel');
  return name;
}

export function readSettings() {
  const file = settingsFile();
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, 'utf8')) ?? {};
  } catch {
    throw new Error(`${file} is not valid JSON. Fix it or delete it`);
  }
}

/** The saved account name, or null. */
export function loadAccount() {
  const { account } = readSettings();
  return account ? cleanAccount(account) : null;
}

/** Saves the name, or removes it when `text` is null. */
export function saveAccount(text) {
  return writeSetting('account', text === null ? null : cleanAccount(text));
}

/** Saves one setting, or removes it when `value` is null. Returns what is saved. */
export function writeSetting(key, value) {
  const settings = readSettings();
  if (value === null) delete settings[key];
  else settings[key] = value;
  mkdirSync(keysDir(), { recursive: true, mode: 0o700 });
  const tmp = `${settingsFile()}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify(settings, null, 2) + '\n', { mode: 0o600 });
    renameSync(tmp, settingsFile());
  } finally {
    rmSync(tmp, { force: true });
  }
  return settings[key] ?? null;
}

export const runAccount = (run) => (run.exists(RUN_ACCOUNT) ? cleanAccount(run.json(RUN_ACCOUNT).account) : null);

/** The shots with "@name" under the follow label of the last shot. Code writes it, so no model can misspell it. */
export function withAccount(shots, account) {
  const last = shots.at(-1);
  const labels = last?.labels ?? [];
  if (!account || !labels.length) return shots;
  const target = labels.find((l) => /\b(follow|subscribe)\b/i.test(l.text)) ?? labels.find((l) => l.style === 'title') ?? labels[0];
  return [...shots.slice(0, -1), { ...last, labels: labels.map((l) => (l === target ? { ...l, sub: `@${account}` } : l)) }];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const arg = process.argv[2];
    const name = arg === undefined ? loadAccount() : saveAccount(arg === '--clear' ? null : arg);
    console.log(name ? `account @${name}` : 'no account name set');
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
