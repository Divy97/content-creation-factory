#!/usr/bin/env node
// The creator's house look: one line that every video's art director follows, for example
// "small hand-painted figurines acting out the story in miniature dioramas". Optional, and not a secret.
// node house.mjs            prints it
// node house.mjs "<text>"   saves it
// node house.mjs --clear    removes it
import { fileURLToPath } from 'node:url';
import { readSettings, writeSetting } from './account.mjs';

/** Where a run keeps its copy, so a later change of the setting never alters a video already started. */
export const RUN_HOUSE = 'house.json';

/** A house look as one tidy line. Throws when it is empty or too long to paste into a prompt. */
export function cleanLook(text) {
  const look = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!look || look.length > 300) throw new Error('a house look is one line of 1 to 300 characters, for example "small hand-painted figurines in miniature dioramas"');
  return look;
}

/** The saved house look, or null. */
export function loadLook() {
  const { look } = readSettings();
  return look ? cleanLook(look) : null;
}

/** Saves the house look, or removes it when `text` is null. */
export const saveLook = (text) => writeSetting('look', text === null ? null : cleanLook(text));

/** The house look a run was started with, or null. */
export const runLook = (run) => (run.exists(RUN_HOUSE) ? cleanLook(run.json(RUN_HOUSE).look) : null);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const arg = process.argv.slice(2).join(' ').trim();
    const look = !arg ? loadLook() : saveLook(arg === '--clear' ? null : arg);
    console.log(look ? `house look: ${look}` : 'no house look set');
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
