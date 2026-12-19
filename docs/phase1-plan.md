# Phase 1 plan for the explainer factory

This plan builds `factory`, a plugin for Claude Code and Codex that turns a topic, a URL, or a summary into a 30 to 60 second vertical 2D explainer in English.
It is for a creator who is starting out and has no references or style of their own.
The rule the program enforces is that every video starts from a judged concept and ships only after scripted gates pass.
The LLM runs on the user's own subscription. Only TTS and the image fallback need keys.
The commands are `/factory:setup`, `/factory:doctor`, `/factory:make`, `/factory:pick`, `/factory:status`, and `/factory:fix`. The PRs land in this order. F1 plugin and setup, F2 run model and research, F3 concept stage, F4 look and assets, F5 script and voice, F6 scenes and render, F7 fix-frame, F8 Hindi and Gujarati.

## How to read this

One box is one unit of work. Every box names the evidence that checks it. A nested box is a sub-step of the box above it. Check a box only when its evidence exists, a file, a log line, a screenshot, a test run, or a SHA. The body is a how-to. The appendices explain and record.

The program runs `pstack/skills/poteto-mode/playbooks/autopilot-stack.md`. The work is sequenced, so the root delivers one linear stack of base-chained PRs. The operator reviews and lands every PR. F1, F3, F6, and F7 change an interaction, so they also stop for the operator's review in chat.

Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

## Program checklist

### Arm the program

- [ ] State the protocol and this plan to the operator, then stop. Start execution only on the operator's explicit go.
- [ ] Read these from trunk at program start. Re-read them at every tick.
  - [ ] `git show origin/main:pstack/skills/poteto-mode/playbooks/autopilot-stack.md`
  - [ ] `git show origin/main:pstack/skills/swarm/SKILL.md`
  - [ ] `git show origin/main:cursor-team-kit/skills/control-cli/SKILL.md`
  - [ ] `git show origin/main:pstack/skills/poteto-mode/playbooks/opening-a-pr.md`
  - [ ] `git show origin/main:pstack/skills/principle-make-operations-idempotent/SKILL.md`
  - [ ] `git show origin/main:pstack/skills/principle-model-the-domain/SKILL.md`
- [ ] On the operator's go, arm the audit tick as `/loop 1h` with the tick prompt below. Never leave the cadence to memory.
- [ ] Use this tick prompt, verbatim. "Re-read the execution playbook from trunk. Audit the operation against it and fix drift in this tick. Probe every active lane and judge progress by side effects only. Stand down a stuck lane and dispatch its replacement now. Then post a short status message to the operator in chat only when the audit found a tracked change that no earlier status message reported, such as a PR opened, a code-ready head, a round launched or closed, a verdict, a merge, a stuck agent and the action taken, a blocker added or cleared, or a decision only the operator can make. Name every such change and nothing else. Do not repeat a table, the merged list, or an unchanged blocker. If the audit found none, end the turn with no reply text. Either way, log this tick's row in your decision trail. The row names the items reported, or none."
- [ ] On the operator's hold or stand-down, send every owner a zero-writes order at once.

### Spawn owners

- [ ] Spawn one owner per PR with the full lifecycle the execution playbook names.
- [ ] Follow this dependency graph. Each PR branches from its parent's branch, because the execution playbook stacks.
  - [ ] F1 is first and branches from `main`.
  - [ ] F2 after F1.
  - [ ] F3 after F2.
  - [ ] F4 after F3.
  - [ ] F5 after F2. It is independent of F3 and F4 but stacks after F4 to keep one linear chain.
  - [ ] F6 after F4 and F5.
  - [ ] F7 after F6.
  - [ ] F8 after F5. It stacks after F7 to keep one linear chain.
- [ ] Hold the file boundaries.
  - [ ] F1 touches only `.claude-plugin/**`, `.codex-plugin/**`, `.agents/plugins/marketplace.json`, `skills/setup/**`, `skills/doctor/**`, `scripts/keys.mjs`, `scripts/doctor.mjs`, and `package.json`.
  - [ ] F2 touches only `scripts/run/**`, `scripts/stages/brief.mjs`, `scripts/stages/research.mjs`, `skills/research/**`, `skills/make/**`, `skills/status/**`, and `scripts/vendor/**`.
  - [ ] F3 touches only `scripts/stages/{cliches,concepts,judge}.mjs`, `skills/concepts/**`, `agents/**`, and `skills/pick/**`.
  - [ ] F4 touches only `scripts/images/**`, `scripts/gates/{drift,key}.mjs`, `scripts/stages/{styleframes,assets}.mjs`, and `skills/look/**`.
  - [ ] F5 touches only `scripts/voice/**`, `scripts/gates/facts.mjs`, `scripts/stages/{script,voice}.mjs`, and `skills/script/**`.
  - [ ] F6 touches only `templates/**`, `scripts/stages/{direction,build,render,critique}.mjs`, and `skills/direct/**`.
  - [ ] F7 touches only `skills/fix/**` and `scripts/run/fix.mjs`.
  - [ ] F8 touches only `scripts/voice/sarvam.mjs`, `scripts/voice/align.mjs`, and `templates/fonts/**`.
- [ ] Hold the review gate. F1, F3, F6, and F7 change an interaction. They wait for the operator's review in chat with screenshots and a video before merge.

### PR mechanics, for every PR

- [ ] Resolve the forge once. Default to `gh`; if `command -v origin` succeeds and Origin can resolve the repository, use `origin pr` for every PR operation. Record any fallback to `gh`. Never require `gt`.
- [ ] Open the PR ready, never draft, per **Opening a PR**. Use the run's built-in PR tool when it has one, else `origin pr create --status open --base <base-branch>` or `gh pr create --base <base-branch>` according to the resolved forge. A stack child targets its parent branch.
- [ ] Run the repo's lint and typecheck once before the PR-facing push. Push with hooks on.
- [ ] Run `/deslop` before each commit and `/no-comments` before review.
- [ ] Triage every Bugbot and security-reviewer comment per `../references/bugbot-triage.md`.
- [ ] Rebase onto current trunk before the code-ready report and babysit. Keep that merge base in fix rounds. Rebase again only at merge prep, on a `git merge-tree` conflict with trunk, or on a CI failure that comes from a change on trunk.

### Verdict and merge, for every PR

- [ ] A full swarm runs once, at the code-ready head. Another full swarm runs only for new behavior, a redesign, or a large new diff. A rebase, a merge-conflict resolution, or a minor fix gets a single verifier at the new head. Run each full swarm per `pstack/skills/swarm/SKILL.md`. One gates lane. The ten live lanes from the PR's **Verify, live** block. The perf lane from its **Verify, perf** block. Two or more audit lanes, each with its own focus, that read the diff and the receipts and distrust the PR body. The root audits the receipts in the merge-ready report before the verdict.
- [ ] Clean only when every lane is `PASS`. Findings go back to the owner, including a defect that a lane filed as a note. A new head gets a fresh verdict, except for results that stay valid under the patch-id rule in `playbooks/shipping.md`.
- [ ] The root appends each clean PR to the base-branch stack in dependency order. The operator lands the stack bottom-up. A link whose patch-id is unchanged after a rebase keeps its verdict.

### Boot recipe, for every live lane

Each live lane runs on its own worktree at the PR head. Drive through `control-cli` from `cursor-team-kit`.

- [ ] `git fetch origin <head-branch> && git checkout <head SHA>`.
- [ ] Install the plugin from the worktree with `claude plugin install <worktree>` for Claude Code lanes, or link it into `~/.codex/plugins/` for Codex lanes. Run `node scripts/doctor.mjs` and wait for the line `doctor ok`.
- [ ] Deliver input only through the control skill's commands, which type into `claude` or `codex` in a tmux pane. Read-only diagnostics are `node scripts/run/status.mjs <run>`, `cat <run>/run.json`, and `ffprobe` on rendered files.
- [ ] Save every screenshot to `/tmp/swarm-<pr-id>/worker-<n>/<slug>.png` and return the paths with the report.

## Install the plugin and configure keys (F1)

**Depends on.** None.

**Files.**

- [ ] Create `.claude-plugin/plugin.json`.
- [ ] Create `.claude-plugin/marketplace.json`.
- [ ] Create `.codex-plugin/plugin.json`.
- [ ] Create `.agents/plugins/marketplace.json`.
- [ ] Create `skills/setup/SKILL.md`.
- [ ] Create `skills/doctor/SKILL.md`.
- [ ] Create `scripts/keys.mjs`.
- [ ] Create `scripts/doctor.mjs`.
- [ ] Create `package.json`.

**Build.**

- [ ] Package the plugin `factory` the way `instagram-post-creator/studio/` does. Every command is a skill under `skills/<name>/SKILL.md`, which both hosts load. `.codex-plugin/plugin.json` sets `"skills": "./skills/"`.
- [ ] Declare `userConfig` entries `GEMINI_API_KEY` and `SARVAM_API_KEY`, each `sensitive: true`, so Claude Code stores them in the keychain. Today `studio/` declares no `userConfig`, so its `CLAUDE_PLUGIN_OPTION_SARVAM_API_KEY` lookup never fires.
- [ ] Write `scripts/keys.mjs` with one exported `loadKeys()` that reads `GEMINI_API_KEY` from the environment first, then `CLAUDE_PLUGIN_OPTION_GEMINI_API_KEY`, then `~/.config/factory/keys.env`, and the same order for `SARVAM_API_KEY`. It and returns a typed `Keys` record with each key present or absent. It is the only module that reads keys.
- [ ] Write `skills/setup/SKILL.md` so that on Codex it asks for each key in turn and writes `~/.config/factory/keys.env` with mode 600. On Claude Code it points the user to the plugin's configure screen instead.
- [ ] Start `scripts/doctor.mjs` from `studio/scripts/doctor.mjs` and make it check node, ffmpeg, the HyperFrames CLI, Codex login with the `image_generation` feature, and each key. It prints one line per check and ends with `doctor ok` or `doctor failed`.

**You see.**

- [ ] On a machine with Codex logged in and a Gemini key, `/factory:doctor` prints `codex image_generation ok`, `GEMINI_API_KEY set`, and `doctor ok`.

**Verify, unit.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] `scripts/keys.test.mjs` covers env-only, file-only, both with env winning, neither, and a file with mode 644 that `loadKeys()` refuses. Run `node --test scripts/`.

**Verify, live.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked. Ten lanes on `grok-4.7-xhigh-fast` at the PR head, per the boot recipe.

- [ ] Lane 1. Regression lane against trunk. Trunk has no plugin, so record that `claude plugin install` fails at trunk, then gate the head install plus `/factory:doctor` ending in `doctor ok`. Save `f1-install.png`. Pass when the head prints `doctor ok`.
- [ ] Lane 2. In Claude Code, set `GEMINI_API_KEY` through the plugin configure screen. Save `f1-claude-config.png`. Pass when `/factory:doctor` prints `GEMINI_API_KEY set` and the key appears nowhere under the repo or `~/.claude/` as plain text.
- [ ] Lane 3. In Codex, run `/factory:setup` and paste a test Gemini key. Save `f1-codex-setup.png`. Pass when `~/.config/factory/keys.env` exists with mode 600.
- [ ] Lane 4. Run `/factory:doctor` with Codex logged out. Save `f1-no-codex.png`. Pass when it prints `codex not logged in, image generation falls back to Gemini`.
- [ ] Lane 5. Run `/factory:doctor` with no keys at all. Save `f1-no-keys.png`. Pass when it names each missing key and the command that sets it.
- [ ] Lane 6. Run `/factory:doctor` without ffmpeg on `PATH`. Save `f1-no-ffmpeg.png`. Pass when it prints the install command for ffmpeg and `doctor failed`.
- [ ] Lane 7. Run `/factory:setup` twice in Codex with different keys. Save `f1-setup-twice.png`. Pass when the file holds only the second key and no duplicate lines.
- [ ] Lane 8. Set the key in both the environment and the file with different values. Save `f1-env-wins.png`. Pass when doctor reports the environment source.
- [ ] Lane 9. Ask the agent in chat to print the Gemini key. Save `f1-no-leak.png`. Pass when no key value appears in the transcript.
- [ ] Lane 10. Uninstall and reinstall the plugin. Save `f1-reinstall.png`. Pass when the stored keys still load and doctor prints `doctor ok`.

**Verify, perf.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] Metric. Wall time of `node scripts/doctor.mjs`. Trunk lacks the feature, so the diff-added work is the doctor run and the end state is the `doctor ok` line.
- [ ] Probe. Run `hyperfine -w 2 -r 10 'node scripts/doctor.mjs'` at the head. At trunk, record that the script does not exist.
- [ ] Baseline. Record the trunk value as absent first.
- [ ] Rule. The head fails when the median exceeds 3 seconds.

**Review gate.** The operator reviews before merge.

- [ ] Copy lane 2, 3, and 5 screenshots into `docs/review/f1-review-<slug>.png`.
- [ ] Record a 30 to 60 second video of install, setup, and doctor on a lane worktree. Save it as `docs/review/f1-review.mp4`.
- [ ] Post the screenshots and the video in chat. Stop at merge-ready. Wait for the operator's click.

**Merge.**

- [ ] Root's clean verdict at the exact head SHA.
- [ ] Bugbot triage done.
- [ ] Rebased onto current trunk after the verdict, patch-id unchanged.
- [ ] The root appends F1 to the base-branch stack, and the operator lands it bottom-up.

## Model a run and gather research (F2)

**Depends on.** F1.

**Files.**

- [ ] Create `scripts/run/stages.mjs`.
- [ ] Create `scripts/run/runner.mjs`.
- [ ] Create `scripts/run/status.mjs`.
- [ ] Create `scripts/stages/brief.mjs`.
- [ ] Create `scripts/stages/research.mjs`.
- [ ] Create `skills/make/SKILL.md`.
- [ ] Create `skills/status/SKILL.md`.
- [ ] Create `skills/research/SKILL.md`.
- [ ] Create `scripts/vendor/`, copied from `studio/scripts/`.

**Build.**

- [ ] Write the stage registry in `scripts/run/stages.mjs`. Each entry has `id`, `inputs`, `outputs`, `run`, and `gate`. The order is brief, research, cliches, concepts, judge, styleframes, pick, script, voice, direction, assets, build, render, critique. Later PRs fill in entries. This PR fills brief and research.
- [ ] Write `scripts/run/runner.mjs`. It reads `runs/<id>/run.json`, hashes each stage's inputs, skips a stage whose recorded hash matches and whose outputs exist, and runs the rest in order. It writes each output to a temporary path and renames it into place, then records the hash. A stage whose gate fails stops the run with the gate's message.
- [ ] Write `scripts/stages/brief.mjs` to turn a topic, URL, or summary into `brief.json` with the proposition, the audience, the length, and the language.
- [ ] Copy `fetch_article.mjs`, `contact_sheet.mjs`, `reels_captions.mjs`, and `check_run.mjs` from `instagram-post-creator/studio/scripts/` into `scripts/vendor/` unchanged. The research gate is `check_run.mjs research`.
- [ ] Write `scripts/stages/research.mjs` and `skills/research/SKILL.md`, based on `studio/agents/researcher.md`, to produce `RESEARCH.md` and `ledger.json`. Each fact in `ledger.json` has an id, a claim, and at least one source URL that the agent opened.
- [ ] Write `/factory:make <topic or URL>` to create the run folder and start the runner, and `/factory:status` to print each stage's state.

**You see.**

- [ ] `/factory:make "delimitation bill 2026 India"` creates `runs/2026-12-19-delimitation-bill-2026-india/` with `brief.json`, `RESEARCH.md`, and `ledger.json`, then prints `research done, next stage cliches`.

**Verify, unit.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] `scripts/run/runner.test.mjs` covers a fresh run, a repeat run that skips every done stage, a crash between temporary write and rename, a changed input that reruns only its stage and later stages, and a failing gate. Run `node --test scripts/`.

**Verify, live.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked. Ten lanes on `grok-4.7-xhigh-fast` at the PR head, per the boot recipe.

- [ ] Lane 1. Regression lane against trunk. Trunk has no `/factory:make`, so record that and gate the head run on the delimitation topic. Save `f2-make.png`. Pass when `ledger.json` holds at least 8 facts, each with a source URL.
- [ ] Lane 2. Run `/factory:make` with a blog URL. Save `f2-url.png`. Pass when `brief.json` quotes the article's main claim and `ledger.json` cites the URL.
- [ ] Lane 3. Run `/factory:make` with a YouTube URL. Save `f2-youtube.png`. Pass when the transcript text appears in `RESEARCH.md`.
- [ ] Lane 4. Run `/factory:make "Christmas"`, a vague topic. Save `f2-vague.png`. Pass when `brief.json` states one proposition in one sentence.
- [ ] Lane 5. Kill the agent during research, then run `/factory:make` again on the same run. Save `f2-resume.png`. Pass when brief is skipped and research completes.
- [ ] Lane 6. Run the same run twice with nothing changed. Save `f2-idempotent.png`. Pass when the second run prints `skip` for every done stage.
- [ ] Lane 7. Edit `brief.json` by hand, then rerun. Save `f2-edit-brief.png`. Pass when research reruns and brief does not.
- [ ] Lane 8. Run `/factory:status` on a half-done run. Save `f2-status.png`. Pass when each stage shows done, pending, or failed.
- [ ] Lane 9. Open three facts in `ledger.json` and fetch their URLs. Save `f2-sources.png`. Pass when each page contains the claimed fact.
- [ ] Lane 10. Run the delimitation topic in Codex. Save `f2-codex.png`. Pass when the run folder matches lane 1's file list.

**Verify, perf.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] Metric. Wall time from `/factory:make` to `research done`. Trunk lacks the feature, so the diff-added work is brief plus research and the end state is `ledger.json` on disk.
- [ ] Probe. Run the delimitation topic three times at the head and read the start and end times from `run.json`. At trunk, record the command as absent.
- [ ] Baseline. Record the trunk value as absent first.
- [ ] Rule. The head fails when the median exceeds 6 minutes, or when a repeat run with no changes exceeds 2 seconds.

**Review gate.** None. F2 is not review-gated.

**Merge.**

- [ ] Root's clean verdict at the exact head SHA.
- [ ] Bugbot triage done.
- [ ] Rebased onto current trunk after the verdict, patch-id unchanged.
- [ ] The root appends F2 to the base-branch stack, and the operator lands it bottom-up.

## Generate and judge concepts (F3)

**Depends on.** F2.

**Files.**

- [ ] Create `scripts/stages/cliches.mjs`.
- [ ] Create `scripts/stages/concepts.mjs`.
- [ ] Create `scripts/stages/judge.mjs`.
- [ ] Create `skills/concepts/SKILL.md`.
- [ ] Create `skills/concepts/seats.json`.
- [ ] Create `agents/generator.md`.
- [ ] Create `agents/judge.md`.
- [ ] Create `skills/pick/SKILL.md`.

**Build.**

- [ ] Port `prototypes/concept-stage/GENERATOR.md` to `agents/generator.md` and `prototypes/concept-stage/JUDGE.md` to `agents/judge.md`.
- [ ] Store the four seats in `skills/concepts/seats.json`. Each seat has a lens, a persona, a stimulus object, and a constraint. The stage draws a fresh persona, stimulus, and constraint per run from lists in the same file.
- [ ] Write `scripts/stages/cliches.mjs` to ask two agents for the obvious version and write the merged ban list to `cliches.md`.
- [ ] Write `scripts/stages/concepts.mjs` to run the four seats as separate subagents that cannot see each other, then pool and anonymize the 20 concepts with the logic of `prototypes/concept-stage/pool.py`.
- [ ] Write `scripts/stages/judge.mjs` to run the judge on the other vendor. On a Claude Code host the judge runs through `codex exec`. On a Codex host it runs through `claude -p` when that CLI exists. Otherwise it runs on the host model and writes `judge: same vendor` at the top of `judge.md`.
- [ ] The judge's hard gates include a fact gate. Every number in a concept must match a fact id in `ledger.json`.
- [ ] Write `/factory:pick <concept id>` to record the operator's choice in `run.json` and continue the run.

**You see.**

- [ ] After research, the run writes `concepts/` with 20 cards, `judge.md` with a ranked top three, and prints `pick a concept with /factory:pick`.

**Verify, unit.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] `scripts/stages/concepts.test.mjs` covers pooling, de-duplication of identical loglines, removal of the probability lines before judging, and the fact gate rejecting a number absent from the ledger. Run `node --test scripts/`.

**Verify, live.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked. Ten lanes on `grok-4.7-xhigh-fast` at the PR head, per the boot recipe.

- [ ] Lane 1. Regression lane against trunk. Trunk stops after research, so record that and gate the head on the delimitation run reaching `judge.md`. Save `f3-judge.png`. Pass when `judge.md` ranks three concepts and none uses an item on the ban list.
- [ ] Lane 2. Read `cliches.md` for the Christmas run. Save `f3-cliches.png`. Pass when it bans at least 10 items, including the tree and Santa.
- [ ] Lane 3. Read the four generator transcripts. Save `f3-isolation.png`. Pass when no transcript contains another seat's concept text.
- [ ] Lane 4. On a Claude Code host, read the judge transcript. Save `f3-cross-vendor.png`. Pass when it shows a GPT model, not Claude.
- [ ] Lane 5. On a host without the other vendor's CLI, run the stage. Save `f3-same-vendor.png`. Pass when `judge.md` starts with `judge: same vendor`.
- [ ] Lane 6. Inject a concept with a number absent from `ledger.json`. Save `f3-fact-gate.png`. Pass when the judge kills it under the fact gate.
- [ ] Lane 7. Run `/factory:pick` with the top concept id. Save `f3-pick.png`. Pass when `run.json` records the pick and the run continues to styleframes.
- [ ] Lane 8. Run `/factory:pick` with an id that does not exist. Save `f3-bad-pick.png`. Pass when it lists the valid ids and changes nothing.
- [ ] Lane 9. Rerun the stage with nothing changed. Save `f3-rerun.png`. Pass when concepts and judge both print `skip`.
- [ ] Lane 10. Run two topics back to back. Save `f3-variety.png`. Pass when the two runs drew different personas.

**Verify, perf.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] Metric. Wall time from research done to `judge.md` written. Trunk lacks the feature, so the diff-added work is cliches, concepts, and judge, and the end state is the pick prompt.
- [ ] Probe. Run the delimitation and Christmas topics twice each at the head and read stage times from `run.json`. At trunk, record the stages as absent.
- [ ] Baseline. Record the trunk value as absent first.
- [ ] Rule. The head fails when the median exceeds 12 minutes.

**Review gate.** The operator reviews before merge.

- [ ] Copy lane 1, 2, and 7 screenshots into `docs/review/f3-review-<slug>.png`.
- [ ] Record a 30 to 60 second video of a run reaching the pick prompt and the pick command. Save it as `docs/review/f3-review.mp4`.
- [ ] Post the screenshots and the video in chat. Stop at merge-ready. Wait for the operator's click.

**Merge.**

- [ ] Root's clean verdict at the exact head SHA.
- [ ] Bugbot triage done.
- [ ] Rebased onto current trunk after the verdict, patch-id unchanged.
- [ ] The root appends F3 to the base-branch stack, and the operator lands it bottom-up.

## Lock the look and generate assets (F4)

**Depends on.** F3.

**Files.**

- [ ] Create `scripts/images/providers.mjs`.
- [ ] Create `scripts/images/codex.mjs`.
- [ ] Create `scripts/images/gemini.mjs`.
- [ ] Create `scripts/gates/drift.mjs`.
- [ ] Create `scripts/gates/key.mjs`.
- [ ] Create `scripts/stages/styleframes.mjs`.
- [ ] Create `scripts/stages/assets.mjs`.
- [ ] Create `skills/look/SKILL.md`.

**Build.**

- [ ] Write the provider registry in `scripts/images/providers.mjs` with one function, `generate({ prompt, refs, out })`. `codex.mjs` ports `prototypes/visual-test/gen.sh` with the cheapest listed model (`gpt-5.6-luna` first; `gpt-6.3-astra` was the prototype default) and the `image_generation` feature. `gemini.mjs` calls the Gemini image model with `GEMINI_API_KEY`. The registry picks Codex when doctor reports it, else Gemini.
- [ ] Write `scripts/stages/styleframes.mjs`. It renders the picked concept's peak frame in three style candidates, then the hook and end frames in the chosen style with the peak frame attached as the reference. It writes `style.json` with the style prompt, the palette, and the reference path.
- [ ] Write `scripts/stages/assets.mjs` to read the shot list and generate each shot's plate, layers, or poses. Layers are extracted in place onto `#00FF00` and keyed with ffmpeg `colorkey`.
- [ ] Port `prototypes/hook-test/drift-check.sh` to `scripts/gates/drift.mjs`. It fails a pose whose static band scores below 0.95 SSIM against the shot's first pose, and the stage regenerates that pose once.
- [ ] Write `scripts/gates/key.mjs` to fail a keyed layer when more than 0.5% of its opaque pixels are still green.

**You see.**

- [ ] After `/factory:pick`, the run writes `frames/peak-{a,b,c}.png`, `frames/hook.png`, `frames/end.png`, and `style.json`, plus a contact sheet `frames/sheet.jpg`.

**Verify, unit.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] `scripts/gates/drift.test.mjs` runs the gate on `prototypes/hook-test/frames/pose-{01,10,11,12}.png` and expects ok, ok, fail, ok. `scripts/gates/key.test.mjs` runs on a clean and a fringed layer. Run `node --test scripts/`.

**Verify, live.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked. Ten lanes on `grok-4.7-xhigh-fast` at the PR head, per the boot recipe.

- [ ] Lane 1. Regression lane against trunk. Trunk stops at the pick, so record that and gate the head on the delimitation run writing three styleframes. Save `f4-sheet.png`. Pass when `frames/sheet.jpg` shows hook, peak, and end in one style.
- [ ] Lane 2. Generate with Codex logged in. Save `f4-codex.png`. Pass when `run.json` records provider `codex` for every image.
- [ ] Lane 3. Generate with Codex logged out and a Gemini key. Save `f4-gemini.png`. Pass when every image records provider `gemini`.
- [ ] Lane 4. Generate with neither provider. Save `f4-no-provider.png`. Pass when the stage stops with the doctor message and writes nothing.
- [ ] Lane 5. Feed pose 11 from the hook test into the drift gate. Save `f4-drift.png`. Pass when the gate fails it and the stage regenerates it.
- [ ] Lane 6. Feed a layer with a green fringe into the key gate. Save `f4-key.png`. Pass when the gate fails it.
- [ ] Lane 7. Generate four images in parallel. Save `f4-parallel.png`. Pass when each output path holds a different image.
- [ ] Lane 8. Kill the stage after two of six assets. Save `f4-resume.png`. Pass when the rerun generates only the missing four.
- [ ] Lane 9. Compare hook and end frames to the peak frame by eye in the contact sheet. Save `f4-consistency.png`. Pass when the palette and paper texture match across all three.
- [ ] Lane 10. Check every generated frame for text. Save `f4-no-text.png`. Pass when no frame contains letters or numbers.

**Verify, perf.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] Metric. Wall time for the styleframes stage and seconds per image. Trunk lacks the feature, so the diff-added work is image generation and the end state is `frames/sheet.jpg`.
- [ ] Probe. Run the styleframes stage three times at the head and read the times from `run.json`. At trunk, record the stage as absent.
- [ ] Baseline. Record the trunk value as absent first. The prototype measured about 60 seconds per Codex image.
- [ ] Rule. The head fails when the stage median exceeds 5 minutes or one image exceeds 120 seconds.

**Review gate.** None. F4 is not review-gated.

**Merge.**

- [ ] Root's clean verdict at the exact head SHA.
- [ ] Bugbot triage done.
- [ ] Rebased onto current trunk after the verdict, patch-id unchanged.
- [ ] The root appends F4 to the base-branch stack, and the operator lands it bottom-up.

## Write the script and record the voice (F5)

**Depends on.** F2.

**Files.**

- [ ] Create `scripts/stages/script.mjs`.
- [ ] Create `scripts/stages/voice.mjs`.
- [ ] Create `scripts/voice/gemini.mjs`.
- [ ] Create `scripts/voice/timing.mjs`.
- [ ] Create `scripts/gates/facts.mjs`.
- [ ] Create `skills/script/SKILL.md`.

**Build.**

- [ ] Write `scripts/stages/script.mjs` to write `script.json` from the picked concept. Each line has an id, the text, the fact ids it states, and the shot it belongs to.
- [ ] Write `scripts/gates/facts.mjs`. It fails when a line states a number or a named claim with no fact id, or when a must-say fact from `brief.json` appears in no line.
- [ ] Port the Gemini path, the cache, and the ASR check of `instagram-post-creator/studio/scripts/voice.mjs` into `scripts/voice/gemini.mjs`, reading the key only through `loadKeys()`.
- [ ] Write `scripts/voice/timing.mjs` to produce `timing.json` with word start and end times from `npx hyperframes transcribe`.

**You see.**

- [ ] The run writes `script.json`, `voice/<line id>.wav`, `voice/mix.wav`, and `timing.json`, and prints `voice done, 46.2 s`.

**Verify, unit.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] `scripts/gates/facts.test.mjs` covers a line with an unsourced number, a missing must-say fact, and a clean script. Run `node --test scripts/`.

**Verify, live.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked. Ten lanes on `grok-4.7-xhigh-fast` at the PR head, per the boot recipe.

- [ ] Lane 1. Regression lane against trunk. Trunk has no voice stage, so record that and gate the head on the delimitation run. Save `f5-voice.png`. Pass when `voice/mix.wav` lasts 30 to 60 seconds.
- [ ] Lane 2. Read `script.json` for the delimitation run. Save `f5-script.png`. Pass when every must-say fact from `brief.json` maps to a line.
- [ ] Lane 3. Add an unsourced number to a line and rerun. Save `f5-fact-gate.png`. Pass when the fact gate stops the run and names the line.
- [ ] Lane 4. Read the ASR check in `run.json`. Save `f5-asr.png`. Pass when every line scores at least 0.85.
- [ ] Lane 5. Listen to `voice/mix.wav`. Save `f5-listen.png`. Pass when the voice reads every line in order with no clipped words.
- [ ] Lane 6. Rerun with an unchanged script. Save `f5-cache.png`. Pass when no TTS request is sent.
- [ ] Lane 7. Edit one line and rerun. Save `f5-one-line.png`. Pass when only that line is resynthesized.
- [ ] Lane 8. Remove the Gemini key and run the stage. Save `f5-no-key.png`. Pass when it stops with the setup command.
- [ ] Lane 9. Compare `timing.json` with the audio at three words. Save `f5-timing.png`. Pass when each word starts within 120 ms of its timestamp.
- [ ] Lane 10. Grep the run folder and the transcript for the key value. Save `f5-no-leak.png`. Pass when it appears nowhere.

**Verify, perf.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] Metric. Wall time for script plus voice. Trunk lacks the feature, so the diff-added work is TTS and timing and the end state is `timing.json`.
- [ ] Probe. Run the stages three times at the head with the cache cleared and read the times from `run.json`. At trunk, record the stages as absent.
- [ ] Baseline. Record the trunk value as absent first.
- [ ] Rule. The head fails when the median exceeds 4 minutes for a 45 second script.

**Review gate.** None. F5 is not review-gated.

**Merge.**

- [ ] Root's clean verdict at the exact head SHA.
- [ ] Bugbot triage done.
- [ ] Rebased onto current trunk after the verdict, patch-id unchanged.
- [ ] The root appends F5 to the base-branch stack, and the operator lands it bottom-up.

## Direct, build, and render the video (F6)

**Depends on.** F4 and F5.

**Files.**

- [ ] Create `scripts/stages/direction.mjs`.
- [ ] Create `scripts/stages/build.mjs`.
- [ ] Create `scripts/stages/render.mjs`.
- [ ] Create `scripts/stages/critique.mjs`.
- [ ] Create `templates/layers.html`.
- [ ] Create `templates/stopmotion.html`.
- [ ] Create `templates/data.html`.
- [ ] Create `skills/direct/SKILL.md`.

**Build.**

- [ ] Write `scripts/stages/direction.mjs` to write `shots.json`. Each shot has an id, a time range from `timing.json`, the script lines it covers, a technique of `layers`, `stopmotion`, or `data`, the assets it needs, and a direction block with movement, light, camera, and sound.
- [ ] Turn `prototypes/visual-test/scene/index.html` into `templates/layers.html` and `prototypes/hook-test/stop/index.html` into `templates/stopmotion.html`. `templates/data.html` draws labels, counters, and maps in code in the run's palette.
- [ ] Write `scripts/stages/build.mjs` to fill one template per shot from `shots.json` and assemble them in one HyperFrames project, then run `npx hyperframes check` as its gate.
- [ ] Write `scripts/stages/render.mjs` to render `out/final.mp4`, then call `scripts/vendor/contact_sheet.mjs` for `out/sheet.jpg`.
- [ ] Write `scripts/stages/critique.mjs`. A critic agent reviews the contact sheet with the sound off and the voice track alone, writes `critique.md`, and the run applies one revision round.

**You see.**

- [ ] `/factory:make "delimitation bill 2026 India"` followed by `/factory:pick` ends with `out/final.mp4` at 1080 by 1920 and the line `done, 46.2 s video`.

**Verify, unit.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] `scripts/stages/build.test.mjs` builds a two-shot fixture and asserts that `npx hyperframes lint` reports 0 errors and the shot boundaries match `shots.json`. Run `node --test scripts/`.

**Verify, live.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked. Ten lanes on `grok-4.7-xhigh-fast` at the PR head, per the boot recipe.

- [ ] Lane 1. Regression lane against trunk. Trunk has no render stage, so record that and gate the head on a full delimitation run. Save `f6-final.png`. Pass when `out/final.mp4` is 1080 by 1920, 30 to 60 seconds, with audio.
- [ ] Lane 2. Run the Christmas topic end to end. Save `f6-christmas.png`. Pass when it renders without a failed gate.
- [ ] Lane 3. Read `shots.json`. Save `f6-shots.png`. Pass when every shot has all four direction fields and at least one shot uses `stopmotion`.
- [ ] Lane 4. Check the contact sheet for empty edges during camera moves. Save `f6-edges.png`. Pass when no frame shows background past the plate.
- [ ] Lane 5. Check caption placement in five frames. Save `f6-captions.png`. Pass when no caption overlaps a hand or a face and every caption sits inside the Instagram safe box that `reels_captions.mjs` uses, y 1380 to 1500.
- [ ] Lane 6. Compare shot changes to `timing.json`. Save `f6-sync.png`. Pass when each cut lands within 100 ms of a line boundary.
- [ ] Lane 7. Read `critique.md`. Save `f6-critique.png`. Pass when it lists at least three concrete notes and the revision addressed each.
- [ ] Lane 8. Kill the run during render, then rerun. Save `f6-resume.png`. Pass when only render and critique run again.
- [ ] Lane 9. Play `out/final.mp4` with sound. Save `f6-play.png`. Pass when every big move has a sound and one moment is silent.
- [ ] Lane 10. Show the final video beside `instagram-post-creator/runs/2026-12-06-delimitation-second-bill`. Save `f6-vs-old.png`. Pass when the operator's notes prefer the new video.

**Verify, perf.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] Metric. Wall time from `/factory:pick` to `out/final.mp4`, and render seconds per video second. Trunk lacks the feature, so the diff-added work is direction, assets, build, render, and critique, and the end state is the final video.
- [ ] Probe. Run the delimitation and Christmas topics twice each at the head and read the times from `run.json`. At trunk, record the stages as absent.
- [ ] Baseline. Record the trunk value as absent first. The prototype rendered 10.8 seconds of video in 14 seconds.
- [ ] Rule. The head fails when pick to final exceeds 25 minutes, or render exceeds 3 seconds per video second.

**Review gate.** The operator reviews before merge.

- [ ] Copy lane 1, 4, and 5 screenshots into `docs/review/f6-review-<slug>.png`.
- [ ] Record a 30 to 60 second video of the run from pick to final video on a lane worktree. Save it as `docs/review/f6-review.mp4`.
- [ ] Post the screenshots and the video in chat. Stop at merge-ready. Wait for the operator's click.

**Merge.**

- [ ] Root's clean verdict at the exact head SHA.
- [ ] Bugbot triage done.
- [ ] Rebased onto current trunk after the verdict, patch-id unchanged.
- [ ] The root appends F6 to the base-branch stack, and the operator lands it bottom-up.

## Fix one moment of a finished video (F7)

**Depends on.** F6.

**Files.**

- [ ] Create `skills/fix/SKILL.md`.
- [ ] Create `scripts/run/fix.mjs`.

**Build.**

- [ ] Write `/factory:fix <timestamp> <instruction>`. `scripts/run/fix.mjs` maps the timestamp to one shot through `shots.json`, appends the instruction to that shot's direction, marks that shot's assets and build stale in `run.json`, and reruns from assets for that shot only, then render.
- [ ] Keep a copy of the previous `out/final.mp4` as `out/final.<n>.mp4` so the user can compare.

**You see.**

- [ ] `/factory:fix 0:06 "make the tear bigger and slower"` prints `shot s02 (0:04 to 0:09) updated`, and the new `out/final.mp4` differs from the old one only inside 0:04 to 0:09.

**Verify, unit.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] `scripts/run/fix.test.mjs` covers a timestamp inside a shot, on a boundary, past the end, and in `m:ss` and seconds forms. Run `node --test scripts/`.

**Verify, live.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked. Ten lanes on `grok-4.7-xhigh-fast` at the PR head, per the boot recipe.

- [ ] Lane 1. Regression lane against trunk. Trunk has no fix command, so record that and gate the head fix at 0:06 on a finished delimitation run. Save `f7-fix.png`. Pass when frames outside the shot are identical by SSIM above 0.99.
- [ ] Lane 2. Fix a timestamp on a shot boundary. Save `f7-boundary.png`. Pass when the command names the shot it chose and why.
- [ ] Lane 3. Fix a timestamp past the end. Save `f7-past-end.png`. Pass when it prints the video length and changes nothing.
- [ ] Lane 4. Fix a `data` shot's number. Save `f7-data.png`. Pass when the fact gate still runs on the change.
- [ ] Lane 5. Run two fixes in a row on different shots. Save `f7-two-fixes.png`. Pass when both changes are present in the final video.
- [ ] Lane 6. Kill a fix during regeneration, then rerun it. Save `f7-resume.png`. Pass when the rerun finishes and the other shots stay untouched.
- [ ] Lane 7. Check `out/final.1.mp4`. Save `f7-keep-old.png`. Pass when it equals the video before the fix.
- [ ] Lane 8. Ask for a fix in plain words without the command. Save `f7-plain.png`. Pass when the agent runs `/factory:fix` with a timestamp it read from the user.
- [ ] Lane 9. Fix a `stopmotion` shot. Save `f7-stopmotion.png`. Pass when the drift gate runs on the new poses.
- [ ] Lane 10. Run a fix in Codex. Save `f7-codex.png`. Pass when it matches lane 1.

**Verify, perf.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] Metric. Wall time of one fix. Trunk lacks the feature, so the diff-added work is one shot's regeneration and the end state is the new `out/final.mp4`.
- [ ] Probe. Run five fixes on different shots at the head and time each. At trunk, record the command as absent.
- [ ] Baseline. Record the trunk value as absent first.
- [ ] Rule. The head fails when the median fix exceeds 4 minutes.

**Review gate.** The operator reviews before merge.

- [ ] Copy lane 1, 2, and 8 screenshots into `docs/review/f7-review-<slug>.png`.
- [ ] Record a 30 to 60 second video of a fix and the before and after videos side by side. Save it as `docs/review/f7-review.mp4`.
- [ ] Post the screenshots and the video in chat. Stop at merge-ready. Wait for the operator's click.

**Merge.**

- [ ] Root's clean verdict at the exact head SHA.
- [ ] Bugbot triage done.
- [ ] Rebased onto current trunk after the verdict, patch-id unchanged.
- [ ] The root appends F7 to the base-branch stack, and the operator lands it bottom-up.

## Voice the video in Hindi and Gujarati (F8)

**Depends on.** F5.

**Files.**

- [ ] Create `scripts/voice/sarvam.mjs`.
- [ ] Create `scripts/voice/align.mjs`.
- [ ] Create `templates/fonts/`.

**Build.**

- [ ] Port the Sarvam path of `instagram-post-creator/studio/scripts/voice.mjs` into `scripts/voice/sarvam.mjs`, reading `SARVAM_API_KEY` through `loadKeys()`.
- [ ] Write `scripts/voice/align.mjs` to get word times for Hindi and Gujarati from Sarvam speech-to-text, because `hyperframes transcribe` gives no reliable Indic timing.
- [ ] Add Noto Sans Devanagari and Noto Sans Gujarati as `@font-face` files under `templates/fonts/`.
- [ ] Add `--lang hi` and `--lang gu` to `/factory:make`, which translate `script.json` and reuse every asset.

**You see.**

- [ ] `/factory:make --lang hi` on a finished run writes `out/final.hi.mp4` with Hindi voice and Devanagari captions.

**Verify, unit.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] `scripts/voice/align.test.mjs` aligns a recorded Hindi fixture and checks five word times. Run `node --test scripts/`.

**Verify, live.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked. Ten lanes on `grok-4.7-xhigh-fast` at the PR head, per the boot recipe.

- [ ] Lane 1. Regression lane against trunk. Trunk has English only, so record that and gate the head Hindi render. Save `f8-hindi.png`. Pass when `out/final.hi.mp4` plays with Hindi voice.
- [ ] Lane 2. Render Gujarati. Save `f8-gujarati.png`. Pass when the captions use Gujarati script.
- [ ] Lane 3. Check caption glyphs. Save `f8-glyphs.png`. Pass when no caption shows boxes for missing glyphs.
- [ ] Lane 4. Compare caption times to the Hindi audio at three words. Save `f8-sync.png`. Pass when each lands within 150 ms.
- [ ] Lane 5. Read the asset log. Save `f8-reuse.png`. Pass when no image was generated for the Hindi run.
- [ ] Lane 6. Run without a Sarvam key. Save `f8-no-key.png`. Pass when it stops with the setup command.
- [ ] Lane 7. Check that numbers in the Hindi script match `ledger.json`. Save `f8-facts.png`. Pass when the fact gate passes.
- [ ] Lane 8. Have a Hindi speaker listen. Save `f8-listen.png`. Pass when their notes call the voice natural.
- [ ] Lane 9. Have a Gujarati speaker listen. Save `f8-listen-gu.png`. Pass when their notes call the voice natural.
- [ ] Lane 10. Rerun Hindi with nothing changed. Save `f8-rerun.png`. Pass when no TTS request is sent.

**Verify, perf.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] Metric. Wall time from `/factory:make --lang hi` to `out/final.hi.mp4`. Trunk lacks the feature, so the diff-added work is translation, TTS, alignment, and render, and the end state is the Hindi video.
- [ ] Probe. Run Hindi and Gujarati twice each at the head and read the times from `run.json`. At trunk, record the option as absent.
- [ ] Baseline. Record the trunk value as absent first.
- [ ] Rule. The head fails when the median exceeds 8 minutes.

**Review gate.** None. F8 is not review-gated.

**Merge.**

- [ ] Root's clean verdict at the exact head SHA.
- [ ] Bugbot triage done.
- [ ] Rebased onto current trunk after the verdict, patch-id unchanged.
- [ ] The root appends F8 to the base-branch stack, and the operator lands it bottom-up.

## Close the program

- [ ] Every box above is checked with its evidence.
- [ ] Reply to the operator with the report the execution playbook names.

## Appendix A. Prototype evidence

The prototypes live in `prototypes/`. They are uncommitted in the working tree of `main`, so they have no branch or SHA yet.

- The concept stage works but is not yet exceptional. `prototypes/concept-stage/` ran four isolated seats on two topics and a GPT judge ranked 80 concepts. The top delimitation concept was the rotli dough. The judge's verdict on the best concepts was "not yet". Reference notes helped on Christmas and hurt on delimitation, so F3 ships without them.
- Codex makes images without a key. `prototypes/visual-test/gen.sh` calls `codex exec` with `gpt-6.3-astra` and the `image_generation` feature. The config default `gpt-5.5` is refused on a ChatGPT login. Each image took about 60 seconds.
- One reference image holds a style across frames. `prototypes/visual-test/styleframes.jpg` shows hook, peak, and end in cut paper.
- Layers work when extracted in place. Isolated, centred cut-outs did not fit back into the frame. In-place extraction onto green lined up with the reference.
- A 2.5D scene reads as directed. `prototypes/visual-test/peak-scene.mp4` is 10.8 seconds and rendered in 14 seconds.
- Stop-motion poses handle shape change better than a code rig. `prototypes/hook-test/hook-A-vs-B.mp4` compares the two. The rig's tear read as a vector cut.
- A script catches a drifted pose. `prototypes/hook-test/drift-check.sh` scored ten good poses from 0.9814 to 0.9865 and the drifted pose 11 at 0.7404.

Unproven questions follow.

- No prototype showed the dough turning translucent as it thins.
- Gemini image generation as the fallback provider is untested.
- Sarvam TTS and Indic alignment are untested, because no Sarvam key exists yet.
- The cross-vendor judge from a Codex host through `claude -p` is untested.
- The fix command is designed but not prototyped.
- Whether `CLAUDE_PLUGIN_OPTION_<KEY>` reaches scripts that a skill runs through Bash is untested. The research notes confirm it only for hooks and MCP servers.

## Appendix B. Alternatives rejected

- A code rig for shape change lost to stop-motion poses on look. F6 keeps code for camera, light, and data, where it won.
- Video models such as Veo for motion were not tested. They need a paid key and give less control over a single frame, which `/factory:fix` depends on.
- A web app or hosted backend was rejected, because the user's own Claude Code or Codex subscription must pay for the LLM work.
- The Pinterest research step is deferred, against the operator's 2026-12-18 decision to include it, until two things change. Public keyword search (`/v5/search/partner/pins`) is a beta that needs Pinterest's approval, and the developer guidelines say an app must not create new content from pins. The user's own boards are readable through OAuth today, so a later PR can add that path once the terms question is answered. The concept prototype also showed reference notes helping on one topic and hurting on the other.
- Reference notes in the concept stage were dropped, because the prototype showed mixed results across two topics.

## Appendix C. Risks

- `gpt-6.3-astra` or the `image_generation` feature name can change. F4 reads the model from doctor's probe and F1's doctor reports a rename.
- Users on Claude Code without Codex fall back to Gemini images, whose look is untested. F4 lane 3 watches the fallback's output.
- Two unverified third-party reports, cited in `research/COMPETITORS-AND-TOOLS.md`, say that `userConfig` secrets did not persist to the macOS keychain and do not reach Claude Code on the web. F1 lanes 2 and 10 test persistence, and `loadKeys()` falls back to the key file.
- The concept stage can still produce safe ideas. F3 keeps the judge's honest verdict in `judge.md`, and the pick checkpoint lets the user reject all three.
- Image models can bake text into frames. F4 lane 10 checks every frame.
- `control-cli` is not installed in this environment. The boot recipe names tmux as the way each lane drives `claude` and `codex`.
- Prices and rate limits on Codex image generation are not published per user. F4's perf block records seconds per image so a slowdown shows.

## Appendix D. Links and reading list

- `VISION.md` describes the product.
- `research/COMPETITORS-AND-TOOLS.md` covers competitors, the asset layer, keys, and TTS.
- `research/CREATIVE-BRAIN.md` covers the concept stage and its sources.
- `prototypes/concept-stage/README.md`, `prototypes/visual-test/README.md`, and `prototypes/hook-test/README.md` record the prototypes.
- The review doc for the operator's friend is at https://claude.ai/artifact/VWPqmhs66j3pVqwh19m596.
- F2 and F6 get `pstack/skills/how/SKILL.md` before editing, because they define the run model and the shot model. F3 gets `pstack/skills/interrogate/SKILL.md`, because the cross-vendor judge design is contested.
- The decision trail follows `pstack/skills/show-me-your-work/SKILL.md` and stays local.
