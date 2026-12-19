// Shared reading and formatting for the concept stages.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeBans, parseBans } from './bans.mjs';

export const skillDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'skills', 'concepts');

export const readPrompt = (name) => readFileSync(join(skillDir, 'prompts', name), 'utf8');
export const readSeats = () => JSON.parse(readFileSync(join(skillDir, 'seats.json'), 'utf8'));

/** Replace {{name}} with a value. A missing name is a bug, so it throws. */
export function fill(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, k) => {
    if (!(k in vars)) throw new Error(`prompt variable ${k} has no value`);
    return vars[k];
  });
}

export const slug = (run) => run.path('.').split('/').filter(Boolean).pop();

export function banList(run) {
  return mergeBans(['cliches/a.md', 'cliches/b.md'].map((f) => (run.exists(f) ? parseBans(run.read(f)) : [])));
}

export const bullets = (items) => items.map((s) => `- ${s}`).join('\n');

export function factLines(ledger) {
  return ledger.facts
    .map((f) => {
      const nums = f.numbers?.length ? ` [numbers: ${f.numbers.join(', ')}]` : '';
      return `- ${f.id}: ${f.claim}${nums} (${f.confidence})`;
    })
    .join('\n');
}

export const briefVars = (brief) => ({
  topic: brief.topic,
  audience: brief.audience || 'a general social media audience',
  seconds: String(brief.seconds ?? 45),
  proposition: brief.proposition || '(open: find the one thing worth saying)',
  angle: brief.angle ? `- Angle: ${brief.angle}` : '',
});

export function renderCard(card, { level = 2, extra = '' } = {}) {
  const h = '#'.repeat(level);
  return [
    `${h} ${card.id ? `${card.id}. ` : ''}${card.title}`,
    `- Logline: ${card.logline}`,
    `- Proposition: ${card.proposition}`,
    `- World: ${card.world}`,
    `- Device: ${card.device}`,
    `- Hook: ${card.hook}`,
    `- Peak: ${card.peak}`,
    `- End: ${card.end}`,
    `- Facts: ${card.factIds.join(', ')}`,
    `- Why not the cliche: ${card.whyNotCliche}`,
    extra,
  ]
    .filter(Boolean)
    .join('\n');
}
