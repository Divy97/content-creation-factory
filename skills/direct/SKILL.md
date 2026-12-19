---
name: direct
description: How the factory turns a script and a voice into a directed, built, and rendered video. Use when the factory run reaches the direction, critique, or revise stage, or when the user asks how a shot list is written, why a cut was rejected, or how to change the look of motion.
---

# Direct, build, and render

The factory does this part with code and two kinds of agent task. You call `factory.mjs next <run>` and follow what it prints. This page says what each stage wants from you.

## The stages

| Stage | Who | Output |
| --- | --- | --- |
| `direction` | one agent, tier best | `cuts/draft/shots.json` |
| `assets:draft` | code | the pictures for the shots |
| `build:draft` | code | `cuts/draft/project/`, a HyperFrames project, and `cuts/draft/build.json` |
| `render:draft` | code | `cuts/draft/video.mp4`, `sheet.jpg`, `frames/` |
| `critique` | two agents, run in parallel | `critique.json`, `critique.md` |
| `revise` | one agent, tier best | `cuts/final/shots.json` |
| `build:final`, `render:final` | code | `out/final.mp4`, `out/sheet.jpg` |

Fixes and language cuts reuse `build` and `render`.

## When `next` returns tasks

Give each task to a fresh subagent with the words "Read <prompt> and follow it". Give the direction and revise tasks to the best model. Run the two critics in parallel and never let one see the other's file. Then call `next` again. If a gate fails, `next` reissues the task with the reasons. Do not fix `shots.json` yourself unless the user asks.

## What the gates check

- `shots.json` follows the format in `docs/contract.md`, every line sits in exactly one shot, every anchor names a real word, and no label sits on the caption band.
- Direction rules, run by `node scripts/scene/check.mjs <run> <cut>`: no shot longer than 12 seconds, something changes about every 2.5 seconds, all four direction fields filled, a camera move and a sound in every shot, two or more techniques and never more than three in a row, a number on screen only with fact ids, and one `hush`.
- Build: every picture exists, no cut-out is empty or fills the frame, the mix is near -14 LUFS with a true peak under -1 dB, and `hyperframes lint` and `check` find no errors.
- Render: 1080 by 1920, has audio, and lasts what the plan says.
- Critique: each critic writes at least 3 notes, each naming a real shot and a concrete change. Revise must change every shot a note names.

## Show the user

At the end `out/final.mp4` and `out/sheet.jpg` exist. Show the sheet and say the length, for example `done, 46.2 s video`.

## When the user wants a different look of motion

Edit the one shot in `cuts/<cut>/shots.json`, never the HTML. The project under `cuts/<cut>/project/` is rebuilt from it. Change an anchor to move a beat, a camera key to change a push, a light entry to change the mood. Then call `next`.
