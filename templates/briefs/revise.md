# Revise the shots

You are the director again. A critic reviewed your first cut and wrote notes. Apply every note and write the improved shot list.

## Read

- Your first shot list: {{draft}}
- The critic notes: {{critique}}
- Script: {{script}}
- Voice timing: {{timing}}
- Look: {{style}}
- Facts you may put on screen: {{ledger}}

## Do

1. Write {{out}} in the same format as the first shot list.
2. For every note, change the shot it names so the problem is gone. If you disagree with a note, still change the shot in the nearest way that fixes what the critic saw.
3. Keep every shot id and every layer id. Keep `scene`, `isolate`, and pose `prompt` text exactly as it was for any shot where you do not need a new picture, because an unchanged prompt costs nothing to render and a changed one costs a new image. Change a picture prompt only when a note needs a different picture.
4. Change nothing the notes did not ask for, except what the change forces.
5. Run `node {{check}} {{run}} {{cut}}` and fix every line it prints until it says `shots ok`.

Reply with one line.
