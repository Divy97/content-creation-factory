// Image generation through OpenRouter chat completions (Gemini image models, a few cents an image).
// Key: OPENROUTER_API_KEY, or the file named by OPENROUTER_API_KEY_FILE. The key never reaches a log or an error.
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { toPng } from './pixels.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const DEFAULT_MODEL = 'google/gemini-3.1-flash-lite-image';

/** The key, or '' when none is set. */
export async function openrouterKey(env = process.env) {
  if (env.OPENROUTER_API_KEY) return env.OPENROUTER_API_KEY.trim();
  if (env.OPENROUTER_API_KEY_FILE) return (await readFile(env.OPENROUTER_API_KEY_FILE, 'utf8').catch(() => '')).trim();
  return '';
}

const mime = (buf) => (buf[0] === 0xff ? 'image/jpeg' : 'image/png');

export async function generate({ prompt, refs = [], out, retries = 2, timeoutMs = 300_000 }) {
  const key = await openrouterKey();
  if (!key) throw new Error('OpenRouter needs OPENROUTER_API_KEY or OPENROUTER_API_KEY_FILE.');
  // A key with spaces or control characters makes fetch echo the header in its error.
  if (!/^[\x21-\x7e]+$/.test(key)) throw new Error('The OpenRouter key has characters a key cannot have. Save it again.');
  const model = process.env.FACTORY_OPENROUTER_MODEL || DEFAULT_MODEL;
  const content = [{ type: 'text', text: prompt }];
  for (const r of refs) {
    const buf = await readFile(r);
    content.push({ type: 'image_url', image_url: { url: `data:${mime(buf)};base64,${buf.toString('base64')}` } });
  }
  const body = JSON.stringify({ model, modalities: ['image', 'text'], messages: [{ role: 'user', content }], image_config: { aspect_ratio: '9:16' } });

  let why = '';
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt) await sleep(3000 * attempt);
    try {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 401 || res.status === 402) throw Object.assign(new Error(`OpenRouter refused the request (HTTP ${res.status}): check the key and the credit balance.`), { fatal: true });
      if (!res.ok) { why = `HTTP ${res.status}`; continue; }
      const json = await res.json();
      const url = json.choices?.[0]?.message?.images?.[0]?.image_url?.url;
      if (!url?.startsWith('data:')) { why = 'the model returned no image'; continue; }
      const dir = await mkdtemp(join(tmpdir(), 'factory-or-'));
      try {
        const raw = join(dir, 'raw');
        await writeFile(raw, Buffer.from(url.split(',', 2)[1], 'base64'));
        await toPng(raw, out);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
      return;
    } catch (e) {
      if (e.fatal) throw e;
      why = e.name === 'TimeoutError' ? `timed out after ${Math.round(timeoutMs / 1000)} s` : String(e.message).replaceAll(key, '***').slice(0, 160);
    }
  }
  throw new Error(`OpenRouter image failed after ${retries + 1} tries: ${why}`.replaceAll(key, '***'));
}
