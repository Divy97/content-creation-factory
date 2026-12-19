---
name: status
description: Use when the user runs /factory:status, or asks where a factory run stands, what is done, what failed, or what is left.
---

# Run status

`<root>` is `${CLAUDE_PLUGIN_ROOT}`. If that shows up unexpanded (Codex), use the folder two levels above this SKILL.md.

With no run named, use the newest folder under `./runs`. Run:

```bash
node "<root>/scripts/factory.mjs" status "<run>"
```

It prints one line per stage: `done`, `pending`, `stale`, or `failed`, then the stage id, then a note. Show the output as it is, then add one line: the next stage that is not `done`, and what the user can do about it.

- `failed`: quote the note. It lists the checks that failed. Say whether the fix is to call `/factory:make` again or to edit the named file by hand.
- `stale`: an input changed after the stage finished, or an output was deleted. Calling `/factory:make` on the run redoes it and the stages after it.
- A stage whose note says `not built yet` is later work in the plugin, not a fault in the run.

Add `--json` when you need the data. Change nothing. Status only reads.
