// `factory.mjs lang <run> <hi or gu>`. Queues a translated cut. It makes nothing: the translate, voice, build, and
// render stages of that language run when `next` reaches them, and they reuse every picture of the current cut.
import { baseLang } from './cuts.mjs';

export const SUPPORTED = { hi: 'Hindi', gu: 'Gujarati' };

export default async function lang(run, args) {
  const code = String(args?.[0] ?? '').trim().toLowerCase();
  if (!code) return { error: 'usage: factory.mjs lang <run> <hi or gu>' };
  if (code === baseLang(run)) return { error: `The video is already in ${SUPPORTED[code] ?? code}. Name another language: hi for Hindi or gu for Gujarati.` };
  if (!SUPPORTED[code]) return { error: `"${code}" is not a language this release can voice. Use hi for Hindi or gu for Gujarati.` };

  const name = SUPPORTED[code];
  const finished = run.state.stages[`render:final`]?.done && run.exists('out/final.mp4');
  if (run.state.langs.includes(code)) {
    return { lang: code, queued: false, message: `${name} is already queued. Call next to make out/final.${code}.mp4. A finished ${name} video is reused as it is.` };
  }
  run.state.langs.push(code);
  run.save();
  return {
    lang: code,
    queued: true,
    message: `${name} queued. Call next to translate the script, voice it, and render out/final.${code}.mp4. Every picture of the current cut is reused.${finished ? '' : ' The English video is not finished yet, so next finishes it first.'}`,
  };
}
