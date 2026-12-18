// Which agent runs us, and which CLI judges. The judge is the other vendor when it exists.
import { spawnSync } from 'node:child_process';

/** FACTORY_HOST wins. Codex sets CODEX_* in the shells it starts. Claude Code sets CLAUDECODE. */
export function detectHost(env = process.env) {
  if (env.FACTORY_HOST === 'claude' || env.FACTORY_HOST === 'codex') return env.FACTORY_HOST;
  const claude = Boolean(env.CLAUDECODE || env.CLAUDE_CODE_ENTRYPOINT);
  const codex = Boolean(env.CODEX_THREAD_ID || env.CODEX_CI || env.CODEX_SANDBOX || env.CODEX_SESSION_ID);
  // Both set means one agent started the other. Set FACTORY_HOST to choose.
  if (codex && !claude) return 'codex';
  return 'claude';
}

export const hasCli = (cmd) => spawnSync(cmd, ['--version'], { stdio: 'ignore' }).status === 0;

/** The first model `codex debug models` lists. The config default fails on ChatGPT logins. */
export function firstCodexModel() {
  const r = spawnSync('codex', ['debug', 'models'], { encoding: 'utf8', maxBuffer: 64 << 20 });
  if (r.status !== 0) return null;
  try {
    const models = JSON.parse(r.stdout).models ?? [];
    return (models.find((m) => m.visibility === 'list') ?? models[0])?.slug ?? null;
  } catch {
    return null;
  }
}

const VENDOR = { codex: 'openai', claude: 'anthropic' };

/**
 * @returns {{ cli: 'codex'|'claude', vendor: string, model: string, crossVendor: boolean }[]}
 *   the plans in the order we try them: the other vendor twice, then the host's own CLI.
 */
export function judgePlans({ env = process.env, has = hasCli, codexModel = firstCodexModel } = {}) {
  const host = detectHost(env);
  const other = host === 'claude' ? 'codex' : 'claude';
  const modelFor = (cli) => env.FACTORY_JUDGE_MODEL || (cli === 'codex' ? codexModel() : 'opus');
  const plan = (cli, crossVendor) => {
    const model = modelFor(cli);
    return model ? { cli, vendor: VENDOR[cli], model, crossVendor } : null;
  };
  const cross = has(other) ? plan(other, true) : null;
  const own = has(host) ? plan(host, false) : null;
  const plans = cross ? [cross, cross, own] : [own, own];
  return plans.filter(Boolean);
}

/** The argument list for one judge call. The prompt arrives on stdin. */
export function judgeArgv(plan, { schemaFile, schemaText, lastFile, dir }) {
  if (plan.cli === 'codex') {
    return [
      'codex', 'exec', '-m', plan.model, '-s', 'read-only', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config',
      '-c', 'model_reasoning_effort="high"', '--output-schema', schemaFile, '-o', lastFile, '-C', dir, '-',
    ];
  }
  return [
    'claude', '-p', '--model', plan.model, '--output-format', 'json', '--json-schema', schemaText,
    '--tools', '', '--no-session-persistence', '--setting-sources', '',
  ];
}
