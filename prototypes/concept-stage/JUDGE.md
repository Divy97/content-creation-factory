# Judge instructions (concept stage)

You are the cross-vendor judge for a concept-selection experiment. Do not edit any file except your two outputs. Do not look at any file other than the ones named here (in particular never open key-*.json or the concepts/ folder).

For each topic (delimitation, christmas), read:
- briefs/<topic>.md
- cliches/<topic>.md
- judge/pool-<topic>.md (about 40 anonymous concepts, IDs like D07 or C12)

## Step 1. Cluster
Group concepts that share the same core idea. Keep the best-written member of each cluster; list the others as duplicates of it.

## Step 2. Hard gates (yes/no for each kept concept)
- **Not the cliché:** its core is not on the ban list and is not one of the default concepts.
- **True:** it carries the must-say facts (delimitation) or states facts that are true (Christmas); no invented facts. Flag doubtful facts.
- **One world:** the visual world fits in one sentence and the whole video lives in it.
- **Makeable:** buildable as 2D illustration and motion graphics in a 45 s vertical video, no live action or 3D.
- **Clear:** a first-time viewer understands the proposition without decoding the metaphor.
Record each kill with its reason.

## Step 3. Pairwise tournament among survivors
If more than 8 survive, first run a single-elimination bracket in random pairs to reduce to 8. Then run a round robin among the final 8: every pair judged twice, once in each order (A vs B, then B vs A), judging fresh each time. Count a win only when both orders agree; otherwise a tie. Criteria, in order: (1) explains, not decorates: the visual world itself makes the proposition understood; (2) surprise with recognition: unexpected but instantly right; (3) stop power in the first 2 s on a phone.

## Output
Write judge/result-<topic>.md with sections: "Clusters", "Kills" (id, gate failed, one line), "Tournament" (every comparison with the winner per order), "Final ranking" (top 8 with wins, ties, and one line on why the top 3 win), and "Judge's honest note": is the best concept here exceptional, or merely competent? Name what is missing.

Be harsh. The default answer is "not yet". Reply with one line per topic naming the top 3 IDs.
