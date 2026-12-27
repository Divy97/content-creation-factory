# Factory contract

This page is the reference for every module boundary in the plugin. Each PR builds against it. If code and this page disagree, fix one of them in the same PR.

Plain Node 20+ ESM (`.mjs`), no npm dependencies, no build step. A plugin install never runs `npm install`. Types are JSDoc.

## Who runs what

`scripts/factory.mjs` is the only entry point. Skills call it and never call a stage directly.

| Command | Effect |
| --- | --- |
| `factory.mjs new "<topic, URL, or summary>" [--lang en] [--runs <dir>]` | Creates `runs/<YYYY-MM-DD>-<slug>/` and prints `{ "run": "<abs path>" }`. `--runs` defaults to `./runs`. |
| `factory.mjs next <run> [--budget 540] [--retry]` | Advances the run until it needs someone, then prints one JSON object (below). |
| `factory.mjs status <run> [--json]` | Prints one line per stage. |
| `factory.mjs pick <run> <concept id>` | Records the choice. |
| `factory.mjs fix <run> <m:ss or seconds> "<instruction>"` | Queues a fix of one shot. |
| `factory.mjs lang <run> <hi or gu>` | Queues a translated cut. |

`next` prints exactly one JSON object on stdout. Progress goes to stderr.

| `status` | Meaning | Other fields |
| --- | --- | --- |
| `tasks` | The host agent must do LLM work. | `stage`, `tasks[]`, `parallel` |
| `again` | The time budget ran out between units. Call `next` again. | `stage`, `progress` |
| `checkpoint` | The user must decide. | `stage`, `message`, `show[]` (absolute paths) |
| `failed` | A gate or a stage failed for good. Exit code 1. | `stage`, `errors[]`, `help` |
| `done` | Nothing is left to do. | `outputs[]` |

A task is `{ id, prompt, out, tier, web }`. `prompt` is the absolute path of a self-contained markdown brief. `out` lists the absolute paths the agent must write. `tier` is `best` or `strong`. The host gives each task to a fresh subagent with the words "Read <prompt> and follow it", so isolated seats never see each other. Then the host calls `next` again, and `next` gates the outputs.

## Stage

Each file `scripts/stages/<name>.mjs` default-exports a factory `(cut) => Stage`. Stages that do not belong to a cut ignore the argument.

```js
/** @typedef {{
 *   id: string,
 *   kind: 'script' | 'agent' | 'checkpoint',
 *   version: number,                                  // bump to invalidate old results
 *   inputs: (run: Run) => string[],                   // run-relative files whose content feeds the stage
 *   outputs: (run: Run) => string[],                  // run-relative files that must exist when done
 *   run?: (run: Run, ctl: { deadline: number, log: (s: string) => void }) => Promise<void | { more: string }>,
 *   tasks?: (run: Run) => { id: string, brief: string, out: string[], tier?: 'best' | 'strong', web?: boolean }[],
 *   gate?: (run: Run) => string[] | Promise<string[]>,       // [] is a pass, each string is a reason
 *   ask?: (run: Run) => null | { message: string, show: string[] }   // null is answered
 * }} Stage */
/** @typedef {{
 *   dir: string, state: object,                       // the parsed run.json: stages, fixes, langs, lang
 *   save: () => void,                                 // writes state to run.json, atomically
 *   path: (rel: string) => string,
 *   read: (rel: string) => string, json: (rel: string) => any, exists: (rel: string) => boolean,
 *   write: (rel: string, data: string | Buffer | object) => void    // atomic, temporary file then rename
 * }} Run */
```

Rules the runner enforces:

- A stage is done when its recorded input hash matches its current inputs plus `version`, and its outputs exist. Done stages print `skip`.
- A not-done stage runs in this order: `tasks` (only the tasks whose outputs are missing), then `ask`, then `run`, then the outputs check, then `gate`.
- A user may edit any output by hand. Only later stages rerun.
- When inputs change, the runner moves the stage's old outputs to `.stale/` before it runs the stage.
- An agent stage returns only the tasks whose outputs are missing, so a killed run keeps finished tasks.
- When a gate fails on an agent stage, the runner appends the reasons to the brief and reissues the tasks, three attempts in all. `--retry` resets the count.
- When a stage finishes, any later stage that lists one of the same output files is no longer done. This is how `render:final` and `render:fix-N`, which both write `out/final.mp4`, stay in step.
- `run.json` is written atomically. A lock file holds the pid, and a lock whose pid is dead is stale. `factory.mjs` takes the lock for `next`, `pick`, `fix`, and `lang`, so a command that finds it held exits with an error that says to wait.
- `pick`, `fix`, and `lang` are modules `scripts/run/<name>.mjs` that default-export `async (run, args) => object`. `args` is the list of words after the run path. They run under the lock and queue work by editing `run.state` and calling `run.save()`. Queued fixes are `state.fixes: [{ n, at, shot, instruction }]` and queued languages are `state.langs: ["hi"]`.

## Stage order

`scripts/run/stages.mjs` exports `stagesFor(run)`, a list of `{ id, load }`. `load()` imports `scripts/stages/<module>.mjs` and calls its factory with the cut, and only the runner calls it, when it reaches the stage. A module that does not exist yet ends the run with `failed` and `help: "stage <id> is not built yet"`.

| Id | Kind | Main outputs |
| --- | --- | --- |
| `brief` | agent | `brief.json` |
| `research` | agent | `RESEARCH.md`, `ledger.json` |
| `cliches` | agent, 2 tasks | `cliches/a.md`, `cliches/b.md` |
| `concepts` | agent, 4 tasks | `concepts/g1.json` to `g4.json` |
| `pool` | script | `pool.json`, `pool.md`, `pool-key.json` |
| `judge` | script | `judge.json`, `judge.md` |
| `look` | agent | `look.json` |
| `peaks` | script | `frames/peak-<concept id>.png` (3), `frames/peaks.jpg` |
| `pick` | checkpoint | `pick.json` |
| `style` | script | `frames/hook.png`, `frames/end.png`, `style.json`, `frames/sheet.jpg` |
| `script` | agent | `script.json`, `listen.json` |
| `voice` | script | `cuts/<lang>-voice/` |
| `direction` | agent | `cuts/draft/shots.json` |
| `assets:draft`, `build:draft`, `render:draft` | script | `cuts/draft/` |
| `critique` | agent | `critique.json` |
| `revise` | agent | `cuts/final/shots.json` |
| `assets:final`, `build:final`, `render:final` | script | `cuts/final/`, `out/final.mp4` |
| for each fix N: `fix:N`, `assets:fix-N`, `build:fix-N`, `render:fix-N` | agent, then script | `cuts/fix-N/`, `out/final.mp4` |
| for each language L: `translate:L`, `voice:L`, `build:L`, `render:L` | agent, then script | `cuts/L/`, `out/final.L.mp4` |

`research` is one agent stage with two rounds of tasks. Three web threads (`claims`, `scale`, `views`) write `research/notes-<thread>-<hash of brief.json>.md`, then one `ledger` task merges the notes into `RESEARCH.md` and `ledger.json`. The hash in the file name makes a changed brief research again, while a failed gate reissues only the merge. The gate needs 8 or more facts, `mustSay` facts of high confidence, two or more sites, every `brief.sourceUrls` entry cited, and then fetches each source URL. A page that loads without the quote or its numbers fails, a blocked page only warns, and the result is saved as `sources-check.json`. With `FACTORY_FAKE=1` the fetch is skipped. The runner also creates the folders of a task's outputs when it issues the task.

A cut is one version of the video. `cut` is `{ id, lang, shots, script, voice, dir }`, where `shots`, `script`, and `voice` are run-relative paths. Draft, final, each fix, and each language are cuts, so the fix and language paths reuse the same three stages. `scripts/run/cuts.mjs` exports `cutsFor(run)`, `cut(run, id)`, `currentCut(run)` (the last fix, else final), and `previousCut(run, id)` (the cut a fix starts from).

| Cut | `dir` | `shots` | `script` | `voice` |
| --- | --- | --- | --- | --- |
| `draft`, `final` | `cuts/<id>` | `cuts/<id>/shots.json` | `script.json` | `cuts/<lang>-voice`, with `lang` from `brief.lang` |
| `fix-N` | `cuts/fix-N` | `cuts/fix-N/shots.json`, starting from the previous cut's shots | `script.json` | as above |
| language `L` | `cuts/L` | the shots of the current cut | `cuts/L/script.json` | `cuts/L-voice` |

Language stages come after every fix stage, and a language cut reads the current cut's shots. A language queued before a later fix therefore rebuilds on the fixed shots, and does not translate again, because translation reads only the script. A module `voice` is the stage `voice` for the draft cut and `voice:L` for a language cut.

## Data shapes

`scripts/run/validate.mjs` exports one function per shape. Each returns a list of reasons and is called at the gate only.

```jsonc
// brief.json
{ "topic": "", "proposition": "one sentence", "audience": "", "lang": "en", "seconds": 45,
  "angle": "", "sourceUrls": [] }   // seconds is 30 to 90 and only a guide: the script gate checks 25 to 90 s spoken, not the brief. mustSay lives in ledger.json: research reads brief.json, so it cannot rewrite it

// ledger.json
{ "facts": [{ "id": "F1", "claim": "", "numbers": ["543", "824"], "confidence": "high|medium",
              "sources": [{ "url": "", "quote": "" }] }],
  "views": [{ "who": "", "position": "", "url": "" }], "mustSay": ["F1"] }

// concepts/gN.json is an array of 5, and pool.json is the same cards with ids C01 to C20
{ "title": "", "probability": 0.05, "logline": "", "proposition": "", "world": "", "device": "",
  "hook": "", "peak": "", "end": "", "factIds": ["F1"], "whyNotCliche": "" }

// judge.json
{ "judge": { "vendor": "openai|anthropic|google", "model": "", "crossVendor": true },
  "ranking": [{ "id": "C07", "why": "" }],                    // at least 3
  "kills": [{ "id": "C02", "gate": "cliche|true|world|makeable|clear", "why": "" }],
  "verdict": "exceptional|competent", "missing": "" }

// look.json, one entry per top-three concept
{ "looks": [{ "conceptId": "C07", "name": "cut paper", "style": "the full style prompt", "palette": ["#0d1028"],
              "font": "Courier Prime", "peak": "image prompt", "hook": "", "end": "" }] }

// pick.json   { "conceptId": "C07" }
// style.json  one look entry plus { "ref": "frames/peak-C07.png" }

// script.json
{ "title": "", "lines": [{ "id": "l1", "text": "", "factIds": ["F1"], "delivery": "" }], "caption": "post caption" }

// listen.json  written by a cold reader who saw only the spoken lines
{ "message": "one sentence", "stake": "one sentence or unclear", "metaphor": "what it stands for or unclear",
  "confusing": [{ "line": "l3", "why": "" }], "clarity": 4 }

// <voice dir>/timing.json, with vo.wav beside it
{ "seconds": 44.2, "lines": [{ "id": "l1", "start": 0.3, "end": 3.1, "words": [{ "w": "This", "s": 0.3, "e": 0.45 }] }] }

// critique.json
{ "notes": [{ "shot": "s03", "problem": "", "change": "" }] }
```

## Shots

`shots.json` is the declarative description of the video. The direction agent writes it, code renders it, and a fix edits one entry. Nobody writes scene HTML by hand.

```jsonc
{ "shots": [{
  "id": "s01", "lines": ["l1"], "technique": "layers|stopmotion|data",
  "direction": { "movement": "", "light": "", "camera": "", "sound": "" },
  "scene": "prompt for the full keyframe, without text",
  "key": "green|magenta",
  "layers":  [{ "id": "hand", "isolate": "the left hand holding the thin rotli", "depth": 0.6,
                "enter": { "type": "rise|drop|left|right|pop|fade|none", "at": T, "dur": 0.9 },
                "moves": [{ "at": T, "dur": 0.5, "x": 0, "y": -40, "scale": 1, "rotate": 2, "opacity": 1, "ease": "" }],
                "idle": "none|sway|float|tremble" }],
  "poses":   [{ "id": "p1", "prompt": "what changes in this pose", "at": T }],
  "camera":  [{ "at": T, "zoom": 1.15, "fx": 264, "fy": 918, "dur": 4, "ease": "" }],
  "lights":  [{ "type": "dark|glow|flicker|spot", "at": T, "dur": 0.4, "x": 0, "y": 0, "r": 300, "color": "#ffdc8c", "to": 1 }],
  "particles": [{ "type": "dust|puff|sparks", "at": T, "dur": 2, "x": 0, "y": 0, "count": 40 }],
  "labels":  [{ "id": "n1", "style": "tag|title|number|note", "kicker": "BIHAR", "text": "22 lakh", "sub": "people per MP",
                "x": 70, "y": 1000, "w": 430, "at": T, "dur": 3, "countFrom": 0, "factIds": ["F13"] }],
  "marks":   [{ "id": "m1", "type": "bars|units|line", "x": 130, "y": 330, "w": 820, "h": 800, "at": T, "dur": 3,
                "per": 1, "unit": "1 lakh people", "items": [{ "name": "Kerala", "value": 12, "text": "12 lakh", "hero": false, "factIds": ["F2"] }] }],
  "sfx":     [{ "name": "click", "at": T, "gain": 1 }],
  "shake":   [{ "at": T, "strength": 1 }],
  "transition": "cut|fade|whip"
}] }
```

- The canvas is 1080 by 1920. Captions own y 1380 to 1500. No label may overlap that band. A label's box is `x`, `y`, `w` by a height set by its style (`tag` 90, `title` 200, `number` 240, `note` 140, plus 60 when it has `sub`), and the validator and the build both use these heights.
- `T` is an anchor: `{ "line": "l1", "word": 4, "offset": 0.1 }`, or `{ "line": "l1", "frac": 0.6 }`. `word` is a zero-based index into the line's words, and an anchor names a line of its own shot. The build resolves anchors against `timing.json`, so a translated cut retimes itself. For a translated cut, a word index becomes the same fraction of the line.
- A shot runs from the start of its first line to the start of the next shot's first line. Every script line belongs to exactly one shot, in order.
- `layers` needs 1 to 4 layers. `stopmotion` needs 5 to 12 poses. `data` needs labels and may have no layers.
- The renderer clamps the camera, so a move can never show past the plate. It also keeps the camera moving from the first frame of a shot to the last, through fades and whips: a move of 0.8 s or more is spread over the shot and is fastest inside its window, a shorter one is a snap that keeps its timing.
- `marks` are charts drawn in code from the run's palette. A `data` shot still needs a label, usually a title. `sfx` names are `click tick pop thump drop stamp knock rip rustle scratch whoosh swish riser chime coin hum sizzle` and `hush`, which is silence, not a sound. A lights entry may carry `"layer": "<id>"` to light one layer only.
- `scripts/scene/check.mjs <run> <cut>` adds the direction rules the gate enforces: no shot over 12 seconds, a change at least every 2.5 seconds, all four direction fields, a camera move and a sound in every shot, no more than three shots in a row with one technique, a fact id behind every number, and one or two `hush`.

## Assets

`cuts/<cut>/assets.json` maps `<shot id>.keyframe`, `.plate`, `.layer.<id>`, and `.pose.<id>` to files under `assets/`. A value is a run-relative path, or a path relative to the cut folder, or `{ "file": path }`. A layer file is a full-frame RGBA cut-out. A translated cut reads the assets of the current cut. Files are named by the hash of prompt, references, and kind. An unchanged shot therefore costs nothing in a later cut.

`scripts/images/providers.mjs` exports `pickProvider()` and `generate({ prompt, refs, out, provider })`. Providers are `codex`, `gemini`, and `fake`. `scripts/keys.mjs` exports `loadKeys()` and is the only reader of secrets. A key value never reaches a log, a file in the run, or an error message.

## Build and render

- `build:<cut>` writes `cuts/<cut>/project/` (a HyperFrames project: `index.html`, `scene.css`, `engine.js`, `gsap.min.js`, `fonts/`, `assets/` with `mix.wav`) and `cuts/<cut>/build.json` (`seconds`, `shots[{id,start,end,technique}]`, `loudness`, `hash`). Its gate runs `hyperframes lint` and `check`, and fails on a missing picture, an empty or full-frame cut-out, or a mix away from -14 LUFS. All code is in `scripts/scene/` and `scripts/audio/`, and the one scene engine is `templates/engine.js`, not one HTML file per technique.
- `render:<cut>` writes `cuts/<cut>/video.mp4`, `sheet.jpg` (one frame per shot), `frames/<shot id>.jpg`, and `render.json`. The final cut and each fix also write `out/final.mp4` and `out/sheet.jpg`. A language cut writes `out/final.<lang>.mp4`.
- `critique` runs two isolated tasks, `eyes` (pictures, no sound) and `ears` (words and sound plan, no pictures). They write `critique/eyes.json` and `critique/ears.json`. The stage merges them into `critique.json` (each note gains `by`) and `critique.md`. Each critic needs at least 3 notes.
- `revise` is owned by F6 (`scripts/stages/revise.mjs`). It writes `cuts/final/shots.json` and fails when a shot named in a note is unchanged.

- `scripts/account.mjs` keeps the creator's optional account name in `settings.json` beside the key file. `new` copies it into the run as `account.json`, which is an input of every build. The build and the screen gate add `@name` as the `sub` of the follow label in the last shot. No agent writes it, and the voice never says it.
- `scripts/house.mjs` keeps the creator's optional house look, one line such as "small hand-painted figurines in miniature dioramas", in the same `settings.json`. `new` copies it into the run as `house.json`, an input of the look stage. The art director makes all three looks follow it, and the look gate does not count its words when it compares two looks.

## Fix

`factory.mjs fix <run> <m:ss or seconds> "<instruction>"` is `scripts/run/fix.mjs`. It needs a finished video (`out/final.mp4` and the current cut's `build.json`) and no fix still open (a fix is open until `render:fix-N` is done).

- The time is `m:ss`, `h:mm:ss`, or seconds. The shot on screen then is the shot to fix. A shot owns `[start, end)` from the current cut's `build.json`, so a time exactly on a cut belongs to the shot that starts there, and the reply says so. A time at or past the video length prints `{ "error", "seconds" }`, exits 1, and changes nothing.
- On success it copies `out/final.mp4` to `out/final.<n>.mp4`, writes `cuts/fix-<n>/fix.json` (`{ n, at, shot, from, to, instruction }`), pushes `{ n, at, shot, instruction }` onto `state.fixes`, and prints `{ fix, shot, span, why, keeps, message }`. It makes no picture. The plan's "marks assets and build stale" needs no code: the new cut's stages have new inputs, so they run, and only the files of changed prompts are new.
- `fix:<n>` (`scripts/stages/fix.mjs`, brief `templates/briefs/fix.md`) is an agent stage with one task, `fix`, that writes `cuts/fix-<n>/shots.json`. Before the gate, code puts every shot except the asked one back as it was in the previous cut, so no other shot can change. The gate runs the direction rules (`scripts/scene/check.mjs`), so a number still needs a fact id, and it refuses a shot whose `lines` moved or that is unchanged.
- `assets:fix-N`, `build:fix-N`, and `render:fix-N` are the ordinary stages. Assets are named by prompt hash, so a fix that changes only motion makes no image, and a changed prompt makes only that shot's images (a changed `stopmotion` pose goes through the drift gate there).
- The shipped video is one encode, so the pictures outside the fixed shot are identical before encoding but the file is not byte for byte the same. Frames before the fixed shot are exact. Frames after it can differ by encoder noise (SSIM 0.98 or better), and a `whip` transition into the next shot shows about 0.3 s of the fixed shot's last frame.

## Test mode

`FACTORY_FAKE=1` selects the `fake` image provider, a synthetic voice with exact timing, and a canned judge. The whole pipeline then runs offline and free. `test/` holds the suite. Run it with `node --test`.

## What differs from the plan

- The three top concepts each get a rendered peak frame before the pick, because the checkpoint asks the user to choose between concepts they can see. The hook and end frames follow the pick.
- The revision is a second cut, not a loop, so the run stays a straight list.
- Skills live under `skills/<name>/SKILL.md` in both hosts.
- The Claude Code manifest declares no `userConfig` keys. Those values reach only hooks, not the scripts a skill runs, so a key saved there would look set and not work. Both hosts use `scripts/setup-key.mjs`, which the user runs in a terminal.
- A script line has no shot field. The direction stage assigns lines to shots.
- The voice folder also holds `voice.json` (per line: recogniser score, missed words, words a second) and `lines/`, a cache of one clip per line named by a hash of its text and delivery. Gemini speaks the lines missing from the cache in one request, and the take is cut in the longest pause near each line change, because the recogniser's times can be a few tenths of a second off. Sarvam sends one clip per line, which is kept as it came. Gemini gets one request because the free Gemini tier allows 10 requests a day for each model. A model out of quota hands over to the next one.
- `scripts/gates/facts.mjs` also checks the shape of `script.json`: 8 to 36 lines, at most 22 words in a line, no characters a voice reads badly, a delivery note on every line, a spoken length of 25 to 90 s (`brief.seconds` is only a guide), and, for English, a hook of at most 10 words, a last line that is a call to action ("follow" and "share", no fact), at most 3 spoken numbers (or only the must-say ones when those are more), and no content word repeated in neighbouring lines. The script stage then asks a cold reader, who sees only the spoken lines, for `listen.json` (`message`, `stake`, `metaphor`, `confusing`, `clarity`). It is only asked when the script already passes the checks, and it fails the stage when clarity is under 4, the stake or metaphor is "unclear", or `confusing` is not empty.
- The script and voice tests live in `test/script/`, not beside the gate.
- Hindi and Gujarati voice is `scripts/voice/sarvam.mjs`, which fills the same `keyOf`, `speak`, and `transcribe` interface as Gemini and reads the language from the script of the text. Sarvam's REST speech to text takes 30 seconds at most and times a phrase, not a word. So `scripts/voice/align.mjs` cuts the voice track at pauses into pieces under 24 seconds, sends each piece, and spreads the words of every phrase over the speech inside it. The voice stage's `alignScript` then pairs those words with the script and snaps their edges to the audio.
- Noto Sans Devanagari and Noto Sans Gujarati ship in `templates/fonts/` as variable woff2 subsets, and `scripts/scene/fonts.mjs` loads them by file name.
- `translate:L` writes `cuts/L/script.json` from `script.json` with one task (`templates/briefs/translate.md`). Its gate keeps the line ids, `factIds`, and `delivery` notes of the English script, wants the text in the language's script, and runs the fact gate for that language. Numbers are digits, and the gate reads lakh and crore words and the hedge words of Hindi and Gujarati. `factory.mjs lang <run> hi|gu` only queues the language, and says so when it is queued already.
- Labels and marks on screen belong to the shots, which a language cut shares with the English cut, so they stay in English. Only the voice and the captions change.
