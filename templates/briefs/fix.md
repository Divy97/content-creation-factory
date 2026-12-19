# Fix one shot

You are the director again. The video is finished. The user watched it and asked for one change at one moment. Change that shot and nothing else.

## Read

- The request: {{request}}
- The shot list of the video as it is now: {{previous}}
- Script: {{script}}
- Voice timing: {{timing}}
- Look: {{style}}
- Facts you may put on screen: {{ledger}}

## The change

Shot {{shot}}, from {{from}} to {{to}} seconds. The user said:

> {{instruction}}

## Do

1. Copy {{previous}} to {{out}}. Edit only shot {{shot}} in the copy.
2. Make the change the user asked for, in that shot. Keep its `id` and its `lines`, so its place in the video does not move. Keep its `technique` unless the request cannot be done in it.
3. Write the change into the shot's `direction` fields too (movement, light, camera, sound), so the shot list still says what happens.
4. Keep `scene`, every `isolate`, and every pose `prompt` exactly as they were, unless the request needs a different picture. An unchanged prompt costs nothing to render. A changed one costs a new image.
5. Every number on screen needs `factIds` that exist in the ledger. Do not add a number the ledger does not hold.
6. Do not touch any other shot. Code puts the other shots back as they were, so a change there is thrown away.
7. Run `node {{check}} {{run}} {{cut}}` and fix every line it prints until it says `shots ok`.

Reply with one line.
