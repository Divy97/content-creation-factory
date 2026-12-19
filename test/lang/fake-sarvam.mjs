// A stand-in for api.sarvam.ai that answers over the fetch of this process. The voice is the fake tone-per-word voice
// of FACTORY_FAKE, so the true time of every word is known. Speech to text is answered like the real REST API: one
// phrase at a time, with times for the phrase and none for its words.
// The voice stage runs speech to text in a child process, so a test sets NODE_OPTIONS="--import <this file>" and
// FAKE_SARVAM_WORDS (the script words in order). The child then installs the same stand-in on load.
import { fakeLine } from '../../scripts/voice/fake.mjs';
import { decode, speechRuns, wavBuffer } from '../../scripts/voice/mix.mjs';
import { tokensOf } from '../../scripts/voice/timing.mjs';

export const calls = { tts: [], stt: [] };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const burst = (w) => { const { s, e } = fakeLine(w).words[0]; return e - s; };

/** Where in the script words a run of bursts of these lengths sits. */
function locate(corpus, lengths) {
  for (let p = 0; p + lengths.length <= corpus.length; p++) {
    if (lengths.every((len, i) => Math.abs(len - burst(corpus[p + i])) < 0.04)) return p;
  }
  return -1;
}

export function installFakeSarvam({ words = JSON.parse(process.env.FAKE_SARVAM_WORDS || '[]'), group = 3 } = {}) {
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    if (!/(^|\.)sarvam\.ai$|^127\.0\.0\.1$/.test(u.hostname)) return real(url, init);
    if (!init.headers?.['api-subscription-key']) return json({ error: { message: 'missing key' } }, 403);
    if (u.pathname === '/text-to-speech') {
      const body = JSON.parse(init.body);
      calls.tts.push(body);
      const { samples } = fakeLine(body.text);
      return json({ audios: [wavBuffer(samples).toString('base64')] });
    }
    if (u.pathname === '/speech-to-text') {
      const form = init.body;
      calls.stt.push({ language_code: form.get('language_code'), with_timestamps: form.get('with_timestamps') });
      const x = decode(Buffer.from(await form.get('file').arrayBuffer()));
      const runs = speechRuns(x, { bridge: 0.02, min: 0.02 });
      const at = locate(words, runs.map(([a, b]) => b - a));
      if (at < 0) return json({ error: { message: `fake sarvam could not place ${runs.length} bursts` } }, 500);
      const phrases = { words: [], start_time_seconds: [], end_time_seconds: [] };
      for (let i = 0; i < runs.length; i += group) {
        const hit = runs.slice(i, i + group);
        phrases.words.push(words.slice(at + i, at + i + hit.length).join(' '));
        phrases.start_time_seconds.push(hit[0][0]);
        phrases.end_time_seconds.push(hit.at(-1)[1]);
      }
      return json({ request_id: 'fake', transcript: phrases.words.join(' '), timestamps: phrases, language_code: form.get('language_code') });
    }
    return json({ error: { message: `fake sarvam has no ${u.pathname}` } }, 404);
  };
  return () => { globalThis.fetch = real; };
}

export const wordsOf = (script) => script.lines.flatMap((l) => tokensOf(l.text));

if (process.env.FAKE_SARVAM_WORDS) installFakeSarvam();
