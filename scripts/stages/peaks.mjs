// Renders the peak frame of each of the three looks, in parallel, and a labelled contact sheet.
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { imageReasons } from '../gates/image.mjs';
import { makeImage } from '../images/make.mjs';
import { framePrompt } from '../images/prompts.mjs';
import { pickProvider } from '../images/providers.mjs';
import { makeSheet } from '../images/sheet.mjs';

const peakFile = (id) => `frames/peak-${id}.png`;

export default function peaks() {
  const ids = (run) => (run.exists('look.json') ? run.json('look.json').looks.map((l) => l.conceptId) : []);
  return {
    id: 'peaks',
    kind: 'script',
    version: 1,
    inputs: () => ['look.json'],
    outputs: (run) => [...ids(run).map(peakFile), 'frames/peaks.jpg'],
    async run(run, ctl) {
      const looks = run.json('look.json').looks;
      const provider = await pickProvider();
      mkdirSync(run.path('frames'), { recursive: true });
      for (const f of readdirSync(run.path('frames'))) if (f.startsWith('.part-')) rmSync(run.path('frames', f), { force: true });

      const todo = looks.filter((l) => !run.exists(peakFile(l.conceptId)));
      ctl.log(`peaks: ${todo.length} of ${looks.length} to draw with ${provider}`);
      const results = await Promise.allSettled(todo.map((l) => makeImage({
        prompt: framePrompt('peak', l, false),
        out: run.path(peakFile(l.conceptId)),
        label: `peak of concept ${l.conceptId}`,
        provider,
        ocr: true,
        logFile: run.path('gen.jsonl'),
      })));
      const failed = results.find((r) => r.status === 'rejected');
      if (failed) throw failed.reason;

      await makeSheet(run.path('frames/peaks.jpg'), looks.map((l) => ({ file: run.path(peakFile(l.conceptId)), label: l.conceptId })));
    },
    async gate(run) {
      const out = [];
      for (const id of ids(run)) for (const r of await imageReasons(run.path(peakFile(id)))) out.push(`${peakFile(id)}: ${r}`);
      return out;
    },
  };
}
