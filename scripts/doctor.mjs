#!/usr/bin/env node
// Prints one line per check, then `doctor ok` or `doctor failed`. Exit code matches. --json prints the same data as one object.
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HYPERFRAMES_VERSION, MIN_NODE_MAJOR } from './versions.mjs';
import { loadAccount } from './account.mjs';
import { KEY_NAMES, loadKeys } from './keys.mjs';

const TIMEOUT_MS = 2500;
const setupKey = (name) => `node "${fileURLToPath(new URL('./setup-key.mjs', import.meta.url))}" ${name}`;

const installFfmpeg = {
  darwin: 'brew install ffmpeg',
  win32: 'winget install ffmpeg',
}[process.platform] ?? 'sudo apt install ffmpeg';

function run(cmd, args) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: TIMEOUT_MS, encoding: 'utf8' }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        missing: err?.code === 'ENOENT',
        timedOut: Boolean(err?.killed),
        out: `${stdout}\n${stderr}`,
      });
    });
  });
}

const ok = (id, message) => ({ id, status: 'ok', message });
const warn = (id, message, fix) => ({ id, status: 'warn', message, fix });
const fail = (id, message, fix) => ({ id, status: 'fail', message, fix });
const firstLine = (s) => s.trim().split('\n')[0];

async function checkBinary(id, cmd, hint) {
  const r = await run(cmd, ['-version']);
  if (r.ok) return ok(id, `${cmd} ${r.out.match(/version\s+(\S+)/)?.[1] ?? 'found'}`);
  return fail(id, `${cmd} ${r.missing ? 'not found' : 'did not run'}`, hint);
}

async function checkHyperframes() {
  const id = 'hyperframes';
  const r = await run('npx', ['--offline', `hyperframes@${HYPERFRAMES_VERSION}`, '--version']);
  if (r.ok && firstLine(r.out) === HYPERFRAMES_VERSION) return ok(id, `hyperframes ${HYPERFRAMES_VERSION}`);
  return fail(id, `hyperframes ${HYPERFRAMES_VERSION} is not ready${r.timedOut ? ' (timed out)' : ''}`,
    `npx --yes hyperframes@${HYPERFRAMES_VERSION} --version`);
}

// Image generation needs codex or a Gemini key, so a codex problem only fails when no Gemini key exists.
async function checkCodex(hasGemini) {
  const [version, login, features] = await Promise.all([
    run('codex', ['--version']), run('codex', ['login', 'status']), run('codex', ['features', 'list']),
  ]);
  const problem = (id, why, fix) => hasGemini
    ? warn(id, `${why}, image generation falls back to Gemini`, fix)
    : fail(id, `${why} and no GEMINI_API_KEY, so image generation has no provider`, fix);

  if (version.missing) return [problem('codex', 'codex not installed', 'npm install -g @openai/codex')];
  const lines = [ok('codex', `codex ${version.out.match(/\d+\.\d+\.\d+/)?.[0] ?? 'found'}`)];
  if (!login.ok) {
    lines.push(problem('codex-login', 'codex not logged in', 'codex login'));
    return lines;
  }
  lines.push(ok('codex-login', 'codex logged in'));
  const feature = features.out.match(/^image_generation\s.*$/m)?.[0];
  if (!feature) lines.push(problem('codex-image', 'codex has no image_generation feature (renamed?)', 'codex features list'));
  else if (!/\btrue\s*$/.test(feature)) lines.push(problem('codex-image', 'codex image_generation is off', 'codex features enable image_generation'));
  else lines.push(ok('codex-image', 'codex image_generation ok'));
  return lines;
}

async function checkJudge() {
  const [codex, claude] = await Promise.all([run('codex', ['--version']), run('claude', ['--version'])]);
  const missing = [['codex', codex, 'npm install -g @openai/codex'], ['claude', claude, 'curl -fsSL https://claude.ai/install.sh | bash']]
    .filter(([, r]) => r.missing);
  if (!missing.length) return ok('judge', 'judge: codex and claude both found, so the judge can be another vendor');
  return warn('judge', `judge: ${missing.map(([n]) => n).join(' and ')} not found, the judge may share a vendor with the writer`,
    missing.map(([, , fix]) => fix).join(' ; '));
}

function keyChecks(keys) {
  const need = {
    GEMINI_API_KEY: (fix) => fail('GEMINI_API_KEY', 'GEMINI_API_KEY missing (English voice needs it)', fix),
    SARVAM_API_KEY: (fix) => warn('SARVAM_API_KEY', 'SARVAM_API_KEY missing (optional, only for Hindi and Gujarati voice)', fix),
  };
  return KEY_NAMES.map((name) => keys[name]
    ? ok(name, `${name} set (from ${keys[name].source})`)
    : need[name](setupKey(name)));
}

// Optional, so a missing name is never a warning.
function checkAccount() {
  try {
    const name = loadAccount();
    return ok('account', name ? `account name @${name}, shown at the end of each video` : 'account name not set (optional), videos end on "Follow for more"');
  } catch (e) {
    return warn('account', e.message, `node "${fileURLToPath(new URL('./account.mjs', import.meta.url))}" <name>`);
  }
}

async function main() {
  let keys;
  let keyFileProblem = null;
  try {
    keys = loadKeys();
  } catch (e) {
    keyFileProblem = fail('keys-file', e.message.replace(/\.? Fix: .*$/, ''), e.message.match(/Fix: (.*)$/)?.[1]);
    keys = loadKeys({ useFile: false });
  }
  const hasGemini = Boolean(keys.GEMINI_API_KEY);
  const major = Number(process.versions.node.split('.')[0]);

  const groups = await Promise.all([
    [major >= MIN_NODE_MAJOR
      ? ok('node', `node ${process.versions.node}`)
      : fail('node', `node ${process.versions.node} is too old, need ${MIN_NODE_MAJOR} or newer`, 'install Node 20 or newer from https://nodejs.org')],
    checkBinary('ffmpeg', 'ffmpeg', installFfmpeg).then((c) => [c]),
    checkBinary('ffprobe', 'ffprobe', installFfmpeg).then((c) => [c]),
    checkHyperframes().then((c) => [c]),
    checkCodex(hasGemini),
    checkJudge().then((c) => [c]),
    [...(keyFileProblem ? [keyFileProblem] : []), ...keyChecks(keys)],
    [checkAccount()],
  ]);
  const checks = groups.flat();
  const passed = checks.every((c) => c.status !== 'fail');

  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ ok: passed, checks }, null, 2));
  } else {
    for (const c of checks) console.log(`${c.status.padEnd(4)}  ${c.message}${c.fix && c.status !== 'ok' ? `. Fix: ${c.fix}` : ''}`);
    console.log(passed ? 'doctor ok' : 'doctor failed');
  }
  process.exitCode = passed ? 0 : 1;
}

main();
