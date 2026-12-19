// Reading and checking concept cards.
import { checkCard, describe } from './facts.mjs';

export const CARD_KEYS = ['title', 'probability', 'logline', 'proposition', 'world', 'device', 'hook', 'peak', 'end', 'factIds', 'whyNotCliche'];
const TEXT_KEYS = CARD_KEYS.filter((k) => k !== 'probability' && k !== 'factIds');

/** A model may wrap its JSON in a fence. Take what is inside. */
export function parseCards(text) {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  return JSON.parse((fenced ? fenced[1] : text).trim());
}

const words = (s) => String(s).trim().split(/\s+/).length;

/**
 * @param {unknown} cards the content of one seat file
 * @param {{ ledger: object, mustSay: string[], label: string }} ctx
 * @returns {string[]} reasons, empty when the file passes
 */
export function validateCards(cards, { ledger, mustSay, label }) {
  if (!Array.isArray(cards)) return [`${label} must be a JSON array of 5 cards`];
  const reasons = [];
  if (cards.length !== 5) reasons.push(`${label} has ${cards.length} cards and needs exactly 5`);
  cards.forEach((c, i) => {
    const at = `${label} card ${i + 1}${c?.title ? ` "${c.title}"` : ''}`;
    if (!c || typeof c !== 'object') return reasons.push(`${at} is not an object`);
    for (const k of TEXT_KEYS) if (typeof c[k] !== 'string' || !c[k].trim()) reasons.push(`${at} needs a non-empty text field "${k}"`);
    if (typeof c.probability !== 'number' || !(c.probability > 0 && c.probability < 0.1)) reasons.push(`${at} needs a probability above 0 and below 0.10`);
    if (typeof c.proposition === 'string' && words(c.proposition) > 18) reasons.push(`${at} has a proposition of ${words(c.proposition)} words and the limit is 15 (a few more are tolerated)`);
    if (!Array.isArray(c.factIds) || !c.factIds.length) return reasons.push(`${at} needs factIds`);
    const missing = mustSay.filter((id) => !c.factIds.includes(id));
    if (missing.length) reasons.push(`${at} must list the must-carry facts too, missing ${missing.join(', ')}`);
    if (TEXT_KEYS.every((k) => typeof c[k] === 'string')) {
      for (const line of describe(checkCard(c, ledger))) reasons.push(`${at}: ${line}`);
    }
  });
  const seen = new Set();
  for (const c of cards) {
    const key = norm(c?.logline);
    if (key && seen.has(key)) reasons.push(`${label} repeats the logline "${c.logline}"`);
    seen.add(key);
  }
  return reasons;
}

export const norm = (s) => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
