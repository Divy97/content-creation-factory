# Direct the video

You are the director of a vertical explainer that runs as long as its script, from about 30 seconds up to 120. Code renders what you write, so you never write HTML. You write one file, `shots.json`: a list of shots that turns the script into a film. The quality bar is Kurzgesagt, Vox, and NYT graphics, in our own style. Our last project failed because it made flat, samey slides. Every shot below must be a moment, not a slide.

## Read first

Read these files. Look at the three images, because every picture you ask for must live in that world.

- Script: {{script}}
- Voice timing, one entry per word: {{timing}}
- Look (palette, font, style prompt): {{style}}
- Brief (proposition, audience, length): {{brief}}
- Facts you may put on screen: {{ledger}}
- Concept the video is built on: {{concept}}
- Hook frame: {{hook}}
- End frame: {{end}}
- Peak frame: {{peak}}

## What to write

Write {{out}}. Then run `node {{check}} {{run}} {{cut}}` and `node {{screen}} {{run}} {{cut}}` and fix every line they print until they say `shots ok` and `screen ok`.

```jsonc
{ "shots": [{
  "id": "s01", "lines": ["l1"], "technique": "layers|stopmotion|data",
  "direction": { "movement": "", "light": "", "camera": "", "sound": "" },   // all four, in plain words, what actually happens
  "scene": "prompt for the full keyframe, no text in it",
  "key": "green|magenta",           // layers only: the key colour the subject does not contain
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
                "per": 1, "unit": "1 lakh people",
                "items": [{ "name": "Kerala", "value": 12, "text": "12 lakh", "hero": false, "factIds": ["F2"] }] }],
  "sfx":     [{ "name": "click", "at": T, "gain": 1 }],
  "shake":   [{ "at": T, "strength": 1 }],
  "transition": "cut|fade|whip"
}] }
```

Rules of the format:

- The canvas is 1080 by 1920. Captions are drawn by code at y 1380 to 1500. No label or mark may sit on that band or touch it, and no hand or face should sit under it.
- `T` is a moment tied to a word: `{ "line": "l1", "word": 4, "offset": 0.1 }` or `{ "line": "l1", "frac": 0.6 }`. The word is a zero-based index into the words of that line in the timing file. The line must belong to the same shot. Tie every move to the word that names it, so picture and voice land together. Translated cuts retime themselves from these anchors.
- A shot runs from the start of its first line to the start of the next shot's first line. Every script line belongs to exactly one shot, in order.
- `layers` needs 1 to 4 layers. `stopmotion` needs 5 to 12 poses, and no more than the shot can hold: each pose is held at least 0.7 s and swaps to the next in one frame, so a shot of D seconds fits at most floor(D / 0.7) poses. Extra poses are dropped at render and wasted. `data` needs at least one label, usually a `title` that names the idea, and may add marks and have no layers.
- `marks` draw data in code: `bars` (name, value, text per item), `units` (one disc per `per`, with a `unit` key line), `line` (a line chart, at least 2 items). Use `hero: true` on the one item the viewer must see. Give every item `factIds`.
- Sounds you may use: click, tick, pop, thump, drop, stamp, knock, rip, rustle, scratch, whoosh, swish, riser, chime, coin, hum, sizzle, and `hush`. A `hush` is a stretch of silence, not a sound.

## How to direct

1. Open on the hook. Shot s01 starts on the hook frame at second 0, and something already moves in the first half second. Its main subject has enter type `none`, so the very first frame is a full picture. No later shot may open on bare background for more than 0.6 s either: keep the subject there from the start, or let the first mark grow from word 0.
2. One idea per shot. A shot lasts 2 to 7 seconds. Plan about one shot per 3 to 6 seconds of voice: 6 to 14 shots for 45 seconds, 15 to 28 for 90 seconds. Cut at a line, never inside one.
3. Choose the technique for what the shot must do.
   - `stopmotion` for a thing that transforms or builds, such as dough tearing or a crowd growing. Each pose is one beat of that change.
   - `layers` for depth: a plate with cut-outs that enter, move, and settle in front of a camera that pushes in. Name each layer as a single extractable thing in `isolate`, and give layers different depth so they part when the camera moves. A layer must be big enough to cut out, at least about a tenth of the frame, such as a figure, a pan or a pot, and must not be tangled with another layer. A single grain, a coin, a thin chain or a far-off vehicle is too small: the image model cannot separate it, and it then stays frozen in the background. To move many small things, make the group one layer, such as the heap of grains or the stack of cards.
   - `data` for a number or a comparison. Let the number arrive with a counter or a mark that builds. Never show a still table.
   Mix at least two techniques. Never use one technique for more than three shots in a row.
4. Make the camera mean something. Push in on the thing the line names, pull back on a reveal. Every shot has a camera move. The engine spreads each move over the whole shot, so the camera is already moving on the first frame and never stops before the cut, and it swells in the `at` and `dur` window you give. So tie the window to the word that matters, and give the first key `dur` 0 for the opening frame. A move shorter than 0.8 s is a snap: it keeps its exact timing, for a hit.
5. Light is the mood. Dim the room with `dark`, warm a point with `glow` or `spot`, use `flicker` for a lamp that is about to fail. Change the light on the turn of the story, not at random.
6. Give every big move a sound, and put exactly one `hush` where the line lands hardest, with the big hit right after it. Match the sound to the material in your `direction.sound`.
7. Put numbers on screen only when a fact in the ledger says them. Every label or mark item with a digit carries its `factIds`. Never invent a number, a name, or a place. At most two labels or marks on screen in one shot. Short text: 1 to 4 words.
8. Labels add, they never echo. A label must not restate words the voice says within about 1.5 seconds of it, before or after. It adds what the voice does not say: a number from the ledger, a name, a contrast, a consequence. If the voice says "faster growing states lose out", the label is not "Faster growers lose"; it is the cost, or the name. If the caption reads "Sounds like more say", the label is not "More say?". A viewer who reads the same words twice sees an amateur edit. The `screen` check measures this.
   - A label never sits in or overlaps the caption band, and never sits on another label. Count its real height: a kicker adds about 48 px and a sub about 60 px to the box, a `number` is 240 to 330 px tall, a `title` 200 px or more. The engine nudges a label that touches the band to just above or below it, then clamps it inside the canvas, so a tall label asked for low on the screen lands on the caption. Put tall labels high (y 70 to 1000) and keep a label low only when it is short (a `tag` or `note` with no kicker).
   - A label appears fully in one move. Write complete text, no partial word reveal, no typing on, nothing that fills in half-drawn, unless it is a counter (`countFrom`). A `title` reveals word by word 0.07 s apart, so keep a title to 1 to 3 words. Start every label early enough that it has landed before the shot ends.
9. Write each `scene` as a still you could photograph: the same world, light, palette, and material as the hook frame, one clear subject, calm space at the top and bottom for text, nothing in the caption band. No words, numbers, or logos in any picture prompt. A stopmotion pose prompt says only what changes from the pose before it, and names what must not change (who is tall, how full the basket is), because poses swap with a hard cut and any drift shows.
10. End on a clean end card. The last line of the script is a spoken call to action ("follow for more ...", "share with ..."). Its shot holds the last picture, or the concept's end frame, with a slow push, and shows a short on-screen `Follow for more` plus a share cue ("Share it with a friend"), at most two labels, 1 to 4 words each, with no new facts and no numbers. This is the one place a label may repeat the voice. Do not fade to black and do not dim the light at the end: the video never ends on black, the picture stays on screen to the last frame. Never write an account name yourself: when the creator has set one, code adds it as a line under the `Follow` label, so use a `title` for that label and leave about 70 px free below it.
11. Vary the rhythm. Do not give three shots the same length or the same camera move. A quiet shot after a loud one is a feature.

Write the file, run the check, fix, and reply with one line.
