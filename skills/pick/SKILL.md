---
name: pick
description: Choose which of the three judged concepts the video is built from. Use when the run is waiting at the pick checkpoint, or when the user names a concept id such as C07.
argument-hint: "<concept id>"
---

# Pick a concept

The run stops at a checkpoint after the judge. The judge ranked 20 concepts and kept three. The user decides which one becomes the video.

## Steps

1. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/factory.mjs" pick <run> <concept id>`. In Codex the plugin root is the folder of this skill's plugin. The run folder is the one `next` printed.
2. If it prints `{"error": "... Valid ids: ..."}`, nothing changed. Show the user the valid ids and ask again. Do not guess an id.
3. If it prints `{"picked": "<id>", ...}`, call `next <run>` to continue. The run goes on to the style stage for that concept.

## When the user has no id yet

Show them the checkpoint output. It has the three loglines, the judge's verdict and what is missing. Open `judge.md` in the run folder if they want the reasons. If peak frames exist, show `frames/peaks.jpg` first. People choose better from pictures than from sentences.

Help them choose. Give your own view in two sentences, name the one you would pick, and say why. Keep it short.

## When none of the three is right

Picking is not forced. Ask what is missing. To steer a new round, put the answer into `angle` in `brief.json`, then call `next`. The concept stages rerun because their input changed, and the old concepts move to `.stale/`.

Only the top three can be picked, because only they get a look and a peak frame. `pool.md` shows all concepts for anyone who wants to read them. To use one that the judge dropped, say so, and edit `judge.json` by hand so its id comes first in `ranking`.

## Notes

- A pick is stored in `pick.json` as `{ "conceptId": "C07" }`. Picking again replaces it, and the stages after it rerun.
- The ids are random per run. C07 in one run has no link to C07 in another.
