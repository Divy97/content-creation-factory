<img src="assets/icon.svg" width="64" height="64" alt="">

# factory

A plugin for Claude Code and Codex that turns a topic, a URL, or a summary into a vertical 2D explainer video of 30 to 120 seconds. The language model runs on your own subscription. Only voice and the image fallback need API keys.

## Install

Claude Code:

```
/plugin marketplace add Divy97/content-creation-factory
/plugin install factory@factory-marketplace
```

Codex:

```
codex plugin marketplace add Divy97/content-creation-factory
codex plugin add factory@factory-marketplace
```

Needs Node 20 or newer, ffmpeg (with ffprobe), and the HyperFrames CLI. Run `/factory:setup` and it tells you what is missing.

## Keys

| Key | Needed for |
| --- | --- |
| `GEMINI_API_KEY` | English voice. Also draws images when Codex is not available. |
| `SARVAM_API_KEY` | Optional. Hindi and Gujarati voice. |

Never paste a key into a chat. Run this in your own terminal. It hides what you type and writes `~/.config/factory/keys.env` with mode 600:

```
node <plugin folder>/scripts/setup-key.mjs GEMINI_API_KEY
```

`/factory:setup` prints the exact command with the real path. A key is read from the environment first, then from the key file. Set `FACTORY_CONFIG_DIR` to move the key file.

## Account name

Optional. `/factory:setup` asks for your Instagram or YouTube account name and shows it under "Follow for more" at the end of each new video. Change it with `node <plugin folder>/scripts/account.mjs <name>`, or remove it with `--clear`.

## Commands

| Command | What it does |
| --- | --- |
| `/factory:setup` | Checks this machine and explains how to store keys. |
| `/factory:doctor` | One line per check, ending in `doctor ok` or `doctor failed`. |

More commands arrive in later releases: make, pick, status, fix.

## Develop

```
npm test        # node --test, no dependencies
node scripts/doctor.mjs --json
```

The module contract is in `docs/contract.md`. The plan is in `docs/phase1-plan.md`.
