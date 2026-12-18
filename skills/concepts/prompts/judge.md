# Task: judge the concepts

You are the cross-vendor judge for a concept-selection step. You did not write these concepts. Work from this page only. Use no tools, read no files and run no commands. Your whole answer is one JSON object that matches the schema you were given.

Be harsh. Your default verdict is "competent". Call a concept "exceptional" only if you would stop scrolling for it, could not have thought of it first, and it explains the topic better than any version you can picture.

## The brief

- Topic: {{topic}}
- Audience: {{audience}}
- Proposition: {{proposition}}
- Length: {{seconds}} s vertical (9:16) 2D animated explainer

## The facts

{{facts}}

Must be sayable: {{mustSay}}

## The default, which is banned

{{bans}}

## The concepts

{{notes}}

{{pool}}

## Step 1. Cluster

Group concepts that share the same core idea. Keep the best-written member of each group as `keep`. List the others in `duplicates`. A concept alone in its group is its own `keep` with no duplicates. Every id appears exactly once, as a `keep` or as a duplicate.

## Step 2. Hard gates

Test each `keep` on five gates. Record only the failures in `kills`, with the first gate it fails and one line of reason.

- `cliche`: its core is not on the ban list and is not one of the defaults. A banned thing used to subvert is fine. "Hits" in a card are a flag, not a verdict.
- `true`: the story can carry the must-sayable facts without bending them, and it invents nothing. Staging must not contradict a fact, and must not show something the facts do not support, such as an outcome that has not happened.
- `world`: the visual world fits in one sentence and the whole video lives in it.
- `makeable`: it can be built as 2D illustration, layered cut-outs, stop-motion poses and motion graphics, in {{seconds}} s vertical. No live action, no 3D, no crowds of distinct faces.
- `clear`: a first-time viewer understands the proposition without decoding a metaphor. If four props each stand for something different, it fails. If the visual cannot show why the proposition is true, and the voice has to carry it, it fails.

## Step 3. Pairwise tournament

Let the survivors be the `keep`s that passed. If more than 8 survive, first cut them to 8 by comparing random pairs, one at a time. List the 8 in `finalists`. If 8 or fewer survive, all of them are finalists.

Then judge every pair of finalists twice. In the first judgment the pair is shown as A then B. In the second it is shown as B then A. Judge each one fresh, as if you had not seen the other. In each row, `first` is the winning id of the A-then-B judgment and `second` is the winning id of the B-then-A judgment. `why` is one line on what decided the pair. Criteria, in this order:

1. Explains, not decorates: the visual world itself makes the proposition understood, with no help from the voice.
2. Surprise with recognition: unexpected, and instantly right.
3. Stop power in the first 2 s on a phone.

A win counts only when both judgments agree. The program counts them, so do not add them up yourself.

## Step 4. Ranking and verdict

`ranking` lists at least the 3 best finalists, best first, each with one line that says what makes it win. The three must be three different ideas, not three versions of one.

`verdict` is "exceptional" or "competent". `missing` is what the best concept still lacks. Name it plainly. If the verdict is "exceptional", say what you would still check.
