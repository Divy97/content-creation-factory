---
name: look
description: Use when factory.mjs next returns stage look, peaks, or style, or an assets stage, or when an image step fails. Designs the three looks, shows the peak frames, locks the chosen look, and explains image failures.
---

# Look and images

`<root>` is `${CLAUDE_PLUGIN_ROOT}`. If that shows up unexpanded (Codex), use the folder two levels above this SKILL.md. The run folder is `<run>`.

You never call a stage directly. Call `node "<root>/scripts/factory.mjs" next <run>` and read its one JSON object.

## Stage look (tasks)

`status` is `tasks` and `stage` is `look`. There is one task. Give it to a fresh subagent with the words "Read <prompt> and follow it". Use the `tier` the task names. Then call `next` again. If the gate rejects `look.json`, `next` reissues the task with the reasons. Do not write `look.json` yourself.

## Stages peaks and style (scripts)

These draw images and can take a few minutes. `peaks` draws three frames, in parallel. `style` draws the hook and end frames after the pick. If `next` returns `again`, call it again. Nothing is lost between calls.

When `next` returns a `checkpoint` at `pick`, show the user `frames/peaks.jpg` from `show[]`. It has one labelled peak frame per concept. Ask which concept to make. Do not choose for them. After the choice, `/factory:pick` records it.

After the pick, `style` writes `frames/sheet.jpg` (hook, peak, end in one look) and `style.json`. Show the sheet. If the three frames do not look like one artist, say so and offer a rerun of the pick with another concept. Do not edit the frames.

## Stage assets

`assets:<cut>` makes every picture a cut needs from `shots.json`. There is nothing to decide. Call `next` until it moves on.

## When an image step fails

`status` is `failed` and the error says:

- `No image provider is ready`: run `/factory:doctor`. The fix is `codex login` (ChatGPT plan, no key) or `/factory:setup` for a Gemini key. Never ask the user to paste a key in chat.
- `still failing after 3 tries`: the model kept breaking one rule, and the error names it (drift, green left on a layer, lettering). Call `next --retry` once. If it fails again, show the error and the picture it names under `<run>/assets/` and ask whether to change that shot's `scene` or `isolate` text in `shots.json`.
- `no quota` from Gemini: billing is off for the key. Say so and point to `/factory:setup`.

Every image is recorded in `<run>/gen.jsonl` with its provider and seconds. Read that file if the user asks what was used.
