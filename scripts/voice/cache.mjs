// The cache of finished line clips: one 24 kHz WAV per line, named by a hash of everything that changes the sound.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RATE, wavBuffer } from './mix.mjs';

export const hashOf = (...parts) => createHash('sha1').update(JSON.stringify(parts)).digest('hex').slice(0, 16);

export function readClip(cacheDir, key) {
  const file = join(cacheDir, `${key}.wav`);
  if (!existsSync(file)) return null;
  const bytes = readFileSync(file);
  return new Int16Array(bytes.buffer.slice(bytes.byteOffset + 44, bytes.byteOffset + bytes.length - ((bytes.length - 44) % 2)));
}

export function writeClip(cacheDir, key, samples) {
  mkdirSync(cacheDir, { recursive: true });
  const file = join(cacheDir, `${key}.wav`);
  writeFileSync(`${file}.tmp`, wavBuffer(samples, RATE));
  renameSync(`${file}.tmp`, file);
}
