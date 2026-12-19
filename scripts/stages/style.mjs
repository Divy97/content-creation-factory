// After the pick: hook and end frames in the chosen look, with the peak frame attached as the style reference.
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { imageReasons } from '../gates/image.mjs';
import { makeImage } from '../images/make.mjs';
import { framePrompt } from '../images/prompts.mjs';
import { pickProvider } from '../images/providers.mjs';
import { makeSheet } from '../images/sheet.mjs';

export function chosen(run) {
  const id = run.json('pick.json').conceptId;
  const look = run.json('look.json').looks.find((l) => l.conceptId === id);
  if (!look) throw new Error(`pick.json names ${id}, which has no look`);
  return { id, look, ref: `frames/peak-${id}.png` };
}

export default function style() {
  return {
    id: 'style',
    kind: 'script',
    version: 1,
    inputs: (run) => (run.exists('pick.json') && run.exists('look.json') ? ['pick.json', 'look.json', chosen(run).ref] : ['pick.json', 'look.json']),
    outputs: () => ['frames/hook.png', 'frames/end.png', 'style.json', 'frames/sheet.jpg'],
    async run(run, ctl) {
      const { id, look, ref } = chosen(run);
      const provider = await pickProvider();
      mkdirSync(run.path('frames'), { recursive: true });
      for (const f of readdirSync(run.path('frames'))) if (f.startsWith('.part-')) rmSync(run.path('frames', f), { force: true });

      const todo = ['hook', 'end'].filter((k) => !run.exists(`frames/${k}.png`));
      ctl.log(`style: ${todo.length} frames to draw with ${provider}, reference ${ref}`);
      const results = await Promise.allSettled(todo.map((k) => makeImage({
        prompt: framePrompt(k, look, true),
        refs: [run.path(ref)],
        out: run.path(`frames/${k}.png`),
        label: `${k} frame of concept ${id}`,
        provider,
        ocr: true,
        logFile: run.path('gen.jsonl'),
      })));
      const failed = results.find((r) => r.status === 'rejected');
      if (failed) throw failed.reason;

      await makeSheet(run.path('frames/sheet.jpg'), [
        { file: run.path('frames/hook.png'), label: 'HOOK' },
        { file: run.path(ref), label: 'PEAK' },
        { file: run.path('frames/end.png'), label: 'END' },
      ]);
      run.write('style.json', { ...look, ref });
    },
    async gate(run) {
      const out = [];
      for (const f of ['frames/hook.png', 'frames/end.png']) for (const r of await imageReasons(run.path(f))) out.push(`${f}: ${r}`);
      return out;
    },
  };
}
