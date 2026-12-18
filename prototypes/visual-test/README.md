# Visual test: "Rolled thin in Bihar" (2026-12-19)

The question: can the pipeline draw a strong concept well, keep one style across frames, and animate it so it looks directed?

- Images: GPT Image 2 through `codex exec` on the ChatGPT plan (`gen.sh`). No API key. About 1 minute per image, and runs can go in parallel. Model `gpt-6.3-astra` (the config default gpt-5.5 is refused on a ChatGPT login).
- Style: three candidates for the peak frame (`frames/peak-{A-gouache,B-papercut,C-riso}.png`). Cut paper (B) was chosen because it is the most distinctive and is built in layers by nature.
- Consistency: the hook, end and layer frames were generated with B attached as a reference, and they hold the same look.
- Layers: ask the model to extract an element in place onto #00FF00, then key it with ffmpeg. Ask for elements in place; isolated, centred elements do not fit back into the frame. The clean plates (scene without hands) drift a little between versions, so the bulb-off state is darkened in code.
- Voice: Gemini TTS (`tts.mjs`, key read from the old project's .env).
- SFX: synthesized in ffmpeg.
- Animation: HyperFrames + GSAP (`scene/index.html`) → `peak-scene.mp4`, 10.8 s, rendered in 14 s.
- Code adds what the image model cannot do reliably: light through the paper, the shadow the thick rotli casts, the camera, dust, and the text on tags.

Outputs: `styleframes.jpg` (hook, peak, end) and `peak-scene.mp4`.
