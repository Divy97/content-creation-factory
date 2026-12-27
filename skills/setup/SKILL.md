---
name: setup
description: Use when the user installs factory for the first time, runs /factory:setup, or doctor reports a missing API key. Gets this machine ready and tells the user how to store keys safely.
---

# Factory setup

`<root>` is `${CLAUDE_PLUGIN_ROOT}`. If that shows up unexpanded (Codex), use the folder two levels above this SKILL.md.

## Step 1. Check

```bash
node "<root>/scripts/doctor.mjs"
```

Show the output. Explain each `fail` line and its `Fix:` command. Run a fix only after the user agrees, and never install system packages yourself.

## Step 2. Keys

Keys live in `~/.config/factory/keys.env`, mode 600. Doctor says which are missing:

- `GEMINI_API_KEY` is needed for English voice. It also draws images when Codex is not available.
- `SARVAM_API_KEY` is optional. It is only for Hindi and Gujarati voice.

Never ask for a key in chat, and never accept one if the user pastes it. If they paste one, tell them to rotate it. Give the user this command to run in their own terminal. Its prompt hides what they type:

```bash
node "<root>/scripts/setup-key.mjs" GEMINI_API_KEY
```

Use `SARVAM_API_KEY` in place of the name for the Sarvam key. Running it again replaces the old value.

## Step 3. Account name (optional)

Skip this step if doctor already shows an account name. Otherwise ask once: "What is your Instagram or YouTube account name? I can show it at the end of every video, under 'Follow for more'. You can skip this." It is public, so it is fine in chat. If they give one, run:

```bash
node "<root>/scripts/account.mjs" "<name>"
```

If they skip, move on and do not ask again. The same command changes the name later, and `--clear` removes it. A change applies to new videos, not to ones already started.

## Step 4. House look (optional)

Ask once: "Do you want one look on every video, for example small hand-painted figurines acting out the story in miniature dioramas? You can skip this, and then each video gets its own look." If they give one, run:

```bash
node "<root>/scripts/house.mjs" "<their look, in one line>"
```

If they skip, move on. The same command changes it later, and `--clear` removes it. A change applies to new videos, not to ones already started.

## Step 5. Confirm

When the user says they ran it, run doctor again. Done when the last line is `doctor ok`.
