// Picks an image provider and runs it. All providers share one call: generate({ prompt, refs, out }).
import { codexStatus, generate as codex } from './codex.mjs';
import { geminiKey, generate as gemini } from './gemini.mjs';
import { generate as fake } from './fake.mjs';

export const PROVIDERS = { codex, gemini, fake };
export const SETUP_HELP = 'No image provider is ready. Run /factory:setup, then /factory:doctor. Either log in to Codex with `codex login` (ChatGPT plan, no key) or set GEMINI_API_KEY.';

let picked;
/** 'codex' when logged in with the image feature, else 'gemini' with a key, else an error naming the setup command. */
export function pickProvider(env = process.env) {
  if (env.FACTORY_FAKE === '1') return Promise.resolve('fake');
  const forced = env.FACTORY_IMAGE_PROVIDER;
  if (forced) {
    if (!PROVIDERS[forced]) return Promise.reject(new Error(`FACTORY_IMAGE_PROVIDER must be codex, gemini, or fake, not "${forced}"`));
    return Promise.resolve(forced);
  }
  picked ??= (async () => {
    if ((await codexStatus()).ok) return 'codex';
    if (await geminiKey()) return 'gemini';
    throw new Error(SETUP_HELP);
  })();
  picked.catch(() => { picked = undefined; });
  return picked;
}

/** Writes a png to `out`, atomically from the caller's view only if `out` is a private temp name. */
export async function generate({ prompt, refs = [], out, provider }) {
  provider ??= await pickProvider();
  const run = PROVIDERS[provider];
  if (!run) throw new Error(`unknown image provider ${provider}`);
  await run({ prompt, refs, out });
  return provider;
}
