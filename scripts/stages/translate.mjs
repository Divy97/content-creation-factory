// Translate stage. One agent task writes cuts/<lang>/script.json from script.json. It reads no picture, so a later
// fix of a shot does not translate again. The gate is the same fact gate as the English script, in that language.
import { checkScript, estimateSeconds, PACE } from '../gates/facts.mjs';
import { script as validateScript } from '../run/validate.mjs';
import { fillBrief } from '../scene/briefs.mjs';

export const LANGUAGES = {
  hi: { name: 'Hindi', script: 'Devanagari', letters: /[\u0900-\u097F]/g, lakh: 'लाख', hedge: '"करीब" or "लगभग"', stop: '"।"' },
  gu: { name: 'Gujarati', script: 'Gujarati', letters: /[\u0A80-\u0AFF]/g, lakh: 'લાખ', hedge: '"લગભગ" or "આશરે"', stop: '"."' },
};
const MIN_SHARE = 0.7;

/** Words that fill `seconds` in `lines` lines at the pace of the voice. */
const wordsFor = (seconds, lines, lang) =>
  Math.round((seconds - PACE.leadSeconds - PACE.gapSeconds * (lines - 1) - PACE.tailSeconds) * PACE[lang].wps);

export default (cut) => {
  const lang = LANGUAGES[cut.lang];
  return {
    id: `translate:${cut.id}`,
    kind: 'agent',
    version: 1,
    inputs: () => ['script.json', 'ledger.json', 'brief.json'],
    outputs: () => [cut.script],
    tasks: (run) => {
      if (!lang) throw new Error(`there is no translation to "${cut.lang}". Hindi (hi) and Gujarati (gu) are built`);
      // The brief's seconds is only a guide, so the target is as long as the English voice will be.
      const source = run.json('script.json');
      const n = source.lines.length;
      const seconds = estimateSeconds(source.lines, 'en');
      return [{
        id: 'translate',
        tier: 'strong',
        out: [cut.script],
        brief: fillBrief('translate', {
          language: lang.name, script: lang.script, lakh: lang.lakh, hedge: lang.hedge, stop: lang.stop,
          words: `${wordsFor(seconds * 0.95, n, cut.lang)} to ${wordsFor(seconds * 1.05, n, cut.lang)}`,
          source: run.path('script.json'), ledger: run.path('ledger.json'), brief: run.path('brief.json'), out: run.path(cut.script),
        }),
      }];
    },
    gate(run) {
      let script;
      try { script = run.json(cut.script); } catch (e) { return [`${cut.script} is not valid JSON: ${e.message}`]; }
      const source = run.json('script.json');
      const ledger = run.json('ledger.json');
      const reasons = [...validateScript(script, { ledger })];
      if (reasons.length) return reasons;
      const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
      if (!same(script.lines.map((l) => l.id), source.lines.map((l) => l.id))) {
        reasons.push(`the lines must be ${source.lines.map((l) => l.id).join(', ')}, the same ids in the same order. Found ${script.lines.map((l) => l.id).join(', ')}`);
      } else {
        script.lines.forEach((l, i) => {
          const was = source.lines[i];
          if (!same(l.factIds, was.factIds)) reasons.push(`${l.id}: factIds must stay ${JSON.stringify(was.factIds)}`);
          if (l.delivery !== was.delivery) reasons.push(`${l.id}: the delivery note must stay "${was.delivery}"`);
          const letters = l.text.match(/\p{L}/gu)?.length ?? 0;
          const right = l.text.match(lang.letters)?.length ?? 0;
          if (letters && right / letters < MIN_SHARE) reasons.push(`${l.id}: the text is not written in ${lang.script} script`);
        });
      }
      if (reasons.length) return reasons;
      return checkScript({ script, ledger, brief: { ...run.json('brief.json'), lang: cut.lang } });
    },
  };
};
