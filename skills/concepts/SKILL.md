---
name: concepts
description: Use when `factory.mjs next` returns tasks for the cliches or concepts stage, or says the judge is running. Covers how to hand the tasks out so the seats stay isolated, and what the judge stage does.
---

# Concept stages

After research, the run makes the video's idea in four steps. `next` drives all of them. This page says what you do at each stop.

| Stage | Who does it | Output |
| --- | --- | --- |
| `cliches` | 2 subagents | `cliches/a.md`, `cliches/b.md`: the obvious version of the topic, and a ban list |
| `concepts` | 4 subagents, one per seat | `concepts/g1.json` to `g4.json`: 5 cards each |
| `pool` | code | `pool.json`, `pool.md`: 20 anonymous cards, no seat, no probability |
| `judge` | code, on the other vendor | `judge.json`, `judge.md`: top three, kills, verdict |

## When `next` returns `status: tasks`

Give each task to its own fresh subagent with exactly these words: `Read <prompt> and follow it`. Use the `generator` agent where the host has it. Use the model for the task's `tier`. Run all the tasks of one `next` result at the same time, because they are independent.

Isolation is the point of the concepts stage. Four seats that see each other converge on the same idea.

- Do not paste a task's content, or any other task's file, into a subagent's prompt.
- Do not read a seat's output and then tell another seat about it.
- Do not send one agent two tasks.

When every subagent has replied, call `next` again. It gates the files. If a gate fails, it rewrites the prompts with the reasons and returns the tasks again, up to three attempts. Hand those out the same way.

## When `next` returns `status: again` during `judge`

The judge is a script. It starts `codex exec` (on Claude Code) or `claude -p` (on Codex), so the judge is a different vendor from the seats that wrote the cards. A call can take several minutes. Run `next` again until it moves on. Do not start a second judge by hand.

If the other vendor's CLI is missing, the judge falls back to the host's own CLI and `judge.md` starts with `judge: same vendor`. Tell the user that the ranking is weaker. Suggest installing the other CLI.

Before the judge sees any card, code kills cards that state a number which is not in the cited facts of `ledger.json`. These show as `true` kills in `judge.md`.

## After the judge

`next` returns a `checkpoint` and asks the user to pick one of the top three. Hand over to the `pick` skill.

## Redoing it

- To get new concepts, change `angle` in `brief.json`, or delete `concepts/`. Then call `next`. Old outputs move to `.stale/`.
- The persona, stimulus, and constraint for each seat are drawn from `seats.json` by run id. A new run draws different ones.
- To add a persona, stimulus, or constraint, add a line to its list in `seats.json`.
