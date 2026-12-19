---
name: script
description: Use when the user wants the voiceover script written, rewritten, or edited, or the English voice recorded or re-recorded for a factory run. Covers the script and voice stages and what to do when their checks fail.
---

# Script and voice

`<root>` is `${CLAUDE_PLUGIN_ROOT}`. If that shows up unexpanded (Codex), use the folder two levels above this SKILL.md. `<run>` is the run folder. Never call a stage file directly. Everything goes through:

```bash
node "<root>/scripts/factory.mjs" next <run>
```

## Write the script

The script stage starts after the user has picked a concept. `next` prints `{ "status": "tasks", "stage": "script", ... }`. Give the one task to a fresh subagent with the words "Read <prompt> and follow it". Then call `next` again. If the script passes its checks, `next` hands out a second task, `listen`: a cold reader who sees only the spoken lines and writes `listen.json` (what the video says, the stake, the metaphor, what confused them, clarity 1 to 5). Give it to another fresh subagent, never the writer, and call `next` again. The script fails if the reader's clarity is under 4, the stake or metaphor is "unclear", or any line is listed as confusing, and the writer gets the reader's words as reasons. The check in `scripts/gates/facts.mjs` runs on `script.json`:

- Every number and named claim in a line must be in a fact the line lists in `factIds`.
- Every must-say fact from `brief.json` must be in a line, with its number.
- A medium confidence fact is attributed or hedged ("about", "roughly", who says it).
- 8 to 36 lines, no more than 22 words in a line, and a spoken length of 25 to 120 s. `brief.seconds` is only a guide.
- No dashes, ellipses, brackets, or emoji in the text.
- Line 1 has at most 10 words. The last line is the call to action: it says "follow" and "share" and cites no fact.
- At most 3 spoken numbers in all, or only the must-say numbers when those are more.
- No content word repeats across two neighbouring lines.

When the check fails, `next` hands the same task back with the reasons added, up to three times. Do not write `script.json` yourself unless the user asks. If it fails for good, show the user the reasons and ask which line to change.

## Edit a line

The user may edit `script.json` by hand. Run `next`. The check runs again, and the voice stage records only the lines whose text or delivery changed. Say so, because that is cheap and fast.

## Record the voice

The voice stage needs no agent. `next` runs it and prints `voice done, 46.2 s`. It writes, in `<run>/cuts/en-voice/`:

- `vo.wav`, the whole narration at -16 LUFS.
- `timing.json`, the start and end of every line and word.
- `voice.json`, how each line scored on the recogniser check (`asr`, at least 0.85 passes) and its words a second.

If `next` fails with a missing `GEMINI_API_KEY`, do not ask for the key in chat. Point the user to `/factory:setup`.

If a line fails the recogniser check after a second take, change that line's text in `script.json`, for instance by spelling out a number or replacing a rare word, and run `next` again.
