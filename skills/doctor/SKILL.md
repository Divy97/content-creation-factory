---
name: doctor
description: Use when the user runs /factory:doctor, or a factory command fails because ffmpeg, HyperFrames, Codex, or an API key might be missing. Checks this machine and prints one line per check.
---

# Factory doctor

`<root>` is `${CLAUDE_PLUGIN_ROOT}`. If that shows up unexpanded (Codex), use the folder two levels above this SKILL.md.

Run:

```bash
node "<root>/scripts/doctor.mjs"
```

Show the output as it is. The last line is `doctor ok` or `doctor failed`.

For each `fail` or `warn` line, tell the user its `Fix:` command and what it changes. Run a fix only after the user agrees. Do not install system packages yourself.

A missing key is never entered in chat. Point the user to `/factory:setup`. Never print a key value.
