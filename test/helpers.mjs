import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const tmp = (prefix = 'factory-test-') => mkdtempSync(join(tmpdir(), prefix));

/** Runs fn with a private FACTORY_CONFIG_DIR and no real key variables, then restores process.env. */
export async function withCleanEnv(extra, fn) {
  const saved = { ...process.env };
  for (const k of Object.keys(process.env)) if (/API_KEY/.test(k)) delete process.env[k];
  const dir = tmp();
  process.env.FACTORY_CONFIG_DIR = dir;
  Object.assign(process.env, extra);
  try {
    return await fn(dir);
  } finally {
    for (const k of Object.keys(process.env)) delete process.env[k];
    Object.assign(process.env, saved);
  }
}

export function fakeBin(dir, name, body) {
  const file = join(dir, name);
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
}
