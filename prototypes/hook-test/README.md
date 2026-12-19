# Hook test: dough rolled until it tears (2026-12-19)

The question: how do we animate a real change of shape, which 2.5D cut-outs cannot show?

- **A, stop-motion poses** (`stop/`, `hook-A-stopmotion.mp4`). 12 poses from ball to tear, generated in parallel by Codex with `ref-hook.png` attached as the style reference. 11 are used: pose 11 is dropped because its camera shifted. They play at about 4 per second, each with a few pixels of seeded jitter. Code adds the camera push, the shake, the flour burst and the text.
- **B, code rig** (`rig/`, `hook-B-rig.mp4`). 3 parts: an empty counter, a dough disc and the hands with the belan. Code moves the belan through 5 strokes, scales and stretches the dough to match, raises its brightness and lowers its opacity, then splits it with 2 clip-paths along one irregular jagged line.
- Both share the voice, the SFX mix and the caption timing (`shared.js`, `shared.css`).

Result: A looks clearly better. Its torn fibres, the light on the ripped edges and the stop-motion jitter suit the cut-paper style. B is fully controllable, but it reads as vector clip-art at the tear. Neither one shows the dough becoming translucent.

Side by side: `hook-A-vs-B.mp4`.
