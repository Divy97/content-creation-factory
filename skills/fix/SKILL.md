---
name: fix
description: Use when the user runs /factory:fix, or asks to change one moment of a finished factory video, such as "at 0:06 make the tear bigger", "the number at 12 seconds is too small", or "slow down the part with the dough". Redoes the one shot on screen at that time and renders the video again.
argument-hint: "<m:ss or seconds> <instruction>"
---

# Fix one moment

`<root>` is `${CLAUDE_PLUGIN_ROOT}`. If that shows up unexpanded (Codex), use the folder two levels above this SKILL.md. Call only `<root>/scripts/factory.mjs`. Never edit `run.json`, and never edit a shot by hand to avoid the command.

The video must be finished: `next` printed `done` and `out/final.mp4` exists. With no run named, use the newest folder under `./runs`.

## Steps

1. Get two things from the user: a time and what to change. A time is `m:ss` such as `0:06`, or seconds such as `6.5`. If the user described the moment in words ("where the dough tears"), open `out/sheet.jpg` and `<run>/cuts/<last cut>/build.json`, find the shot, and say the time you chose. If the time or the change is unclear, ask one question and stop. Do not guess a time.
2. Run:

   ```bash
   node "<root>/scripts/factory.mjs" fix "<run>" "<time>" "<instruction, in the user's words>"
   ```

3. Read what it prints.
   - `{"error": ...}`: nothing changed. Say the error in one sentence. A time past the end names the video length, so ask for a time inside it. A fix still open asks you to run `next` first.
   - `{"fix": N, "shot": ..., "message": ...}`: show the `message`. It names the shot, its span, and why that shot. The old video is already kept as `out/final.N.mp4`.
4. Call `next "<run>"` and follow it as in `/factory:make`. It prints `tasks` with one task, `fix:N`. Give it to a fresh subagent with the words `Read <prompt> and follow it.` Use the best model. Then call `next` again. A failed gate reissues the task with the reasons, up to three times. After that the pictures of that shot are made, the video is built and rendered. A shot with a new picture costs a few images. A shot that only changes motion costs none.
5. When `next` prints `done`, tell the user the new `out/final.mp4` and the kept `out/final.N.mp4`, and say which seconds changed, for example `changed 0:04 to 0:15, the rest is as before`. Show `out/sheet.jpg`.

## Rules

- One fix is one shot. The shot on screen at that time is the shot that changes. A time exactly on a cut belongs to the shot that starts there, and the message says so. If the user meant the shot before, run the command again with a time a little earlier.
- A request that touches two moments is two fixes. Run them one after the other and finish each with `next` first.
- The fix agent may not change other shots. Code puts them back as they were, so say this to a user who asks for a change everywhere.
- A number on a changed shot needs a fact in `ledger.json`. If the user asks for a number that is not there, the gate refuses it. Tell the user and ask for a source, or leave the number out.
- A fix on a `stopmotion` shot makes new poses and checks them for drift. If the gate fails three times, show the reasons.
- If a fix is killed, call `next` again. It continues from the pictures already made and leaves the other shots alone.
- Do not describe the fix as done until `next` prints `done`.
