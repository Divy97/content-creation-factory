<img src="assets/icon.svg" width="64" height="64" alt="">

# factory

A plugin for Claude Code and Codex that turns a topic, a URL, or a summary into a vertical 2D explainer video of 30 to 120 seconds. The language model runs on your own subscription. Only voice and the image fallback need API keys.

## Set up with your agent

Paste this into Claude Code or Codex:

```
Set up the "factory" plugin from https://github.com/Divy97/content-creation-factory on this machine.

1. Install it with the command line of the agent you are:
   Claude Code: claude plugin marketplace add Divy97/content-creation-factory
                claude plugin install factory@factory-marketplace
   Codex:       codex plugin marketplace add Divy97/content-creation-factory
                codex plugin add factory@factory-marketplace
2. Find the installed folder (claude plugin list --json, or codex plugin list --json),
   then follow skills/setup/SKILL.md inside it.
3. Ask me before you install any system software.
4. Never ask me to paste an API key into this chat. Give me the command to run in my own terminal.
5. When the check ends in "doctor ok", tell me to start a new session and how to make my first video.
```

## Install by hand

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
| `/factory:make <topic, URL, or summary>` | Starts a video, or continues one. Stops once so you can choose between three concepts. |
| `/factory:pick <id>` | Chooses the concept, for example `C07`, and carries on with the video. |
| `/factory:status` | Shows where a run stands. |
| `/factory:fix <time> <change>` | Redoes the shot on screen at that time, for example `/factory:fix 0:06 make the number bigger`. |

A run lives in `./runs/<date>-<topic>/` under the folder you start it from. The finished video is `out/final.mp4` inside it.

For a Hindi or Gujarati version, run `/factory:make --lang hi` or `--lang gu` with the run folder. It needs `SARVAM_API_KEY`.

In Codex, ask for the same things in words, for example "use factory to make a video about Christmas".

## Develop

```
npm test        # node --test, no dependencies
node scripts/doctor.mjs --json
```

The module contract is in `docs/contract.md`. The plan is in `docs/phase1-plan.md`.

## License

[MIT](LICENSE). Bundled third-party files keep their own licenses, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
