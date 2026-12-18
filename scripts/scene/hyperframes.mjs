import { delimiter, dirname } from "node:path";
import { HYPERFRAMES_VERSION } from "../versions.mjs";
import { exec } from "./media.mjs";

// npx must come from the Node that runs us, because a shell may wrap or lack it.
export const toolEnv = () => ({ ...process.env, PATH: `${dirname(process.execPath)}${delimiter}${process.env.PATH}`, npm_config_yes: "true", npm_config_prefer_offline: "true" });
export const hyperframesArgs = (...args) => ["-y", `hyperframes@${HYPERFRAMES_VERSION}`, ...args];
export const hyperframes = (args, options) => exec("npx", hyperframesArgs(...args), { env: toolEnv(), ...options });

/** Runs lint and check on a project. Returns reasons, [] is a pass. */
export async function checkProject(dir) {
  const lint = await hyperframes(["lint", "--json", dir]);
  const found = parse(lint.stdout);
  const errors = (found?.findings ?? []).filter((f) => f.severity === "error").map((f) => `lint ${f.code}: ${f.message}`);
  if (lint.code !== 0 && !errors.length) errors.push(`hyperframes lint failed: ${(lint.stderr || lint.stdout.toString()).trim().slice(-400)}`);
  if (errors.length) return errors;
  const check = await hyperframes(["check", "--json", "--no-contrast", "--no-craft", dir]);
  if (check.code === 0) return [];
  const report = parse(check.stdout);
  const reasons = collect(report).map((f) => `check ${f.code}: ${f.message}`);
  return reasons.length ? [...new Set(reasons)].slice(0, 12) : [`hyperframes check failed: ${(check.stderr || check.stdout.toString()).trim().slice(-400)}`];
}

function parse(buffer) {
  const text = buffer.toString();
  try {
    return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  } catch {
    return null;
  }
}
function collect(value, out = []) {
  if (Array.isArray(value)) value.forEach((v) => collect(v, out));
  else if (value && typeof value === "object") {
    if (value.severity === "error" && value.message) out.push(value);
    else Object.values(value).forEach((v) => collect(v, out));
  }
  return out;
}
