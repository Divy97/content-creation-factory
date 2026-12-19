import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DIR = fileURLToPath(new URL("../../templates/briefs/", import.meta.url));
const CHECK = fileURLToPath(new URL("./check.mjs", import.meta.url));

/** Fills a brief template. Every `{{name}}` must have a value, so a typo cannot reach an agent. */
export function fillBrief(name, values) {
  const text = readFileSync(`${DIR}${name}.md`, "utf8");
  return text.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`brief ${name} needs "${key}"`);
    return values[key];
  });
}

/** The values every brief shares. Paths are absolute, because the agent runs in another folder. */
export function commonValues(run, cut) {
  return {
    run: run.dir,
    cut: cut.id,
    check: CHECK,
    script: run.path("script.json"),
    timing: run.path(`${cut.voice}/timing.json`),
    style: run.path("style.json"),
    brief: run.path("brief.json"),
    ledger: run.path("ledger.json"),
    shots: run.path(cut.shots),
  };
}

/** The picked concept card, so the director knows the world and the device. */
export function conceptText(run) {
  try {
    const id = run.json("pick.json").conceptId;
    const card = run.json("pool.json").find((c) => c.id === id);
    return card ? `\n\n\`\`\`json\n${JSON.stringify(card, null, 2)}\n\`\`\`` : `${id} (card not found in ${run.path("pool.json")})`;
  } catch {
    return "not available, work from the script and the look";
  }
}
