import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const KEY_NAMES = ['GEMINI_API_KEY', 'SARVAM_API_KEY'];

export const keysDir = () => process.env.FACTORY_CONFIG_DIR || join(homedir(), '.config', 'factory');
export const keysFile = () => join(keysDir(), 'keys.env');

const unquote = (v) => (/^(['"]).*\1$/.test(v) && v.length > 1 ? v.slice(1, -1) : v);

function parse(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/);
    if (m) out[m[1]] = unquote(m[2].trim());
  }
  return out;
}

function readFileKeys() {
  const file = keysFile();
  if (!existsSync(file)) return {};
  if (process.platform !== 'win32' && statSync(file).mode & 0o077) {
    throw new Error(`${file} is readable by other users. Fix: chmod 600 "${file}"`);
  }
  return parse(readFileSync(file, 'utf8'));
}

// `value` is non-enumerable so JSON.stringify, spreads, and console.log never print it.
function secret(value, source) {
  const key = { source };
  Object.defineProperty(key, 'value', { value, enumerable: false });
  return key;
}

/**
 * @param {{ useFile?: boolean }} [opts] useFile false skips the key file, so a bad file cannot hide the other sources.
 * @returns {Record<string, { value: string, source: 'env' | 'plugin-config' | 'file' } | null>}
 */
export function loadKeys({ useFile = true } = {}) {
  const fromFile = useFile ? readFileKeys() : {};
  const keys = {};
  for (const name of KEY_NAMES) {
    const candidates = [
      ['env', process.env[name]],
      ['plugin-config', process.env[`CLAUDE_PLUGIN_OPTION_${name}`]],
      ['file', fromFile[name]],
    ];
    const hit = candidates.find(([, v]) => v && v.trim());
    keys[name] = hit ? secret(hit[1].trim(), hit[0]) : null;
  }
  return keys;
}

export function saveKey(name, value) {
  if (!KEY_NAMES.includes(name)) throw new Error(`unknown key name, expected one of ${KEY_NAMES.join(', ')}`);
  if (typeof value !== 'string' || !value.trim() || /[\r\n]/.test(value)) {
    throw new Error(`${name} must be one non-empty line`);
  }
  const file = keysFile();
  mkdirSync(keysDir(), { recursive: true, mode: 0o700 });
  const kept = existsSync(file)
    ? readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim() && !new RegExp(`^\\s*(export\\s+)?${name}\\s*=`).test(l))
    : [];
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, [...kept, `${name}=${value.trim()}`].join('\n') + '\n', { mode: 0o600, flag: 'wx' });
    chmodSync(tmp, 0o600);
    renameSync(tmp, file);
  } catch (e) {
    try { unlinkSync(tmp); } catch {}
    throw e;
  }
  return file;
}
