---
name: make
description: Use when the user runs /factory:make with a topic, a URL, or a summary, or asks to make an explainer video, or to resume or continue a factory run. Creates the run folder and drives the pipeline until it needs the user or is done.
---

# Make a video

`<root>` is `${CLAUDE_PLUGIN_ROOT}`. If that shows up unexpanded (Codex), use the folder two levels above this SKILL.md. Call only `<root>/scripts/factory.mjs`. Never call a stage or edit `run.json`.

If the user gave nothing, ask for one topic, URL, or summary and stop.

## Start or resume

- A path to an existing run folder, or the word "continue" with one run under `./runs`: resume it.
- Anything else is the input. Run:

  ```bash
  node "<root>/scripts/factory.mjs" new "<the user's words, unchanged>"
  ```

  It prints `{"run": "<absolute path>"}`. Tell the user the folder name. Pass `--lang en` unless the user named another language.

## A Hindi or Gujarati version

`--lang hi` or `--lang gu` with a run path, or with one run under `./runs`, asks for a translated cut of a video that is finished or being made. It is not a new run, so do not call `new`. Run:

```bash
node "<root>/scripts/factory.mjs" lang "<run>" hi
```

An `{"error": ...}` changed nothing: say it in one sentence and stop. Otherwise call `next` and follow the loop. It gives one `translate:<lang>` task, then voices, builds, and renders `out/final.<lang>.mp4`, and reuses every picture. A voice needs `SARVAM_API_KEY`: if `next` prints `failed` with that name, show its `errors` as they are, which hold the setup command, and stop. Say the `done` outputs with their absolute paths.

## The loop

Run `node "<root>/scripts/factory.mjs" next "<run>"`. It prints one JSON object. Act on `status`, then call `next` again, until it is `checkpoint`, `failed`, or `done`.

- `tasks`: each task has `prompt`, `out`, `tier`, `web`. Give every task to its own fresh subagent with exactly these words: `Read <prompt> and follow it.` Start all tasks of one call together when `parallel` is true. Do not summarize the prompt, add to it, or read the other tasks' outputs yourself. `tier: best` takes your strongest model, `strong` your next one down. A task with `web: true` needs web search and fetch. When all subagents return, call `next`. It checks their files, and may hand the same tasks back with the reasons they failed. That is normal, up to three times.
- `again`: nothing is wrong. Call `next` again.
- `checkpoint`: show the user `message` and view each path in `show` (images with the Read tool). Then stop and wait for their answer. Never answer for them. For a concept choice, the answer goes through `/factory:pick`.
- `failed`: print `errors` and `help` as they are, then stop. When `help` says a stage "is not built yet", say which stage is done and which is next, as `<last done stage> done, next stage <stage>`, and that this release stops there. Do not retry in a loop. If the user wants another try, run `next --retry`.
- `done`: list `outputs` with absolute paths.

While you work, print one short line per finished stage from `stderr`, such as `brief done`. Never show a key value, and never ask the user to paste one in chat.

## Rules

- Do not do a stage's work yourself. A stage that has no subagent has no work for you.
- If `next` says another command holds the lock, wait for it and call again.
- A user may edit any file in the run by hand. Call `next` again and only the later stages rerun.
- Use `/factory:status` to show where the run stands.
