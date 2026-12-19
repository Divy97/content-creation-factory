# Creative brain: how to make the concept exceptional, not obvious

Research date: 10 Dec 2026. Scope: the concept stage of a Claude Code / Codex plugin that turns a topic into a 30 to 60 s vertical 2D explainer rendered with HyperFrames.

This report builds on `COMPETITORS-AND-TOOLS.md`. That report covers the illustration layer (§2) and reel-level quality judging (§3). This report does not repeat them. It covers the step before: choosing the idea. Every factual claim has a link. Text marked **(inferred)** is my judgment. Text marked **(unverified)** comes from a search snippet or a secondary source that I could not check against the original.

---

## Summary

**Why the output is generic.** Preference tuning narrows models toward the typical answer. The root cause is partly in the data: human raters prefer typical text ([Zhang et al. 2025](https://arxiv.org/abs/2510.01171v3)). Different models also converge on the same ideas ([Jiang et al. 2025](https://arxiv.org/abs/2510.22954), [Wenger and Kenett](https://arxiv.org/abs/2501.19361v1)). One model in one context also fixates on its own early ideas ([Deng, Brucks and Toubia 2026](https://arxiv.org/abs/2602.20408)). So "Christmas" becomes tree, Santa and snow in every run, for every user, from every vendor.

**What works inside an agent harness.** We cannot set temperature or min-p in the user's Claude Code or Codex session. We do control prompts, context and subagents. That is enough. The best-supported, prompt-only levers are:
1. **Verbalized sampling** with a tail threshold: ask for 5 concepts with probabilities, each below 0.10. It raised creative-writing diversity 1.6 to 2.1x ([Zhang et al.](https://arxiv.org/abs/2510.01171v3)).
2. **Independent generators plus a persona and step-by-step ideation**. Separate contexts break fixation. Persona plus chain-of-thought gave the highest idea diversity in one study ([Deng et al.](https://arxiv.org/abs/2602.20408)).
3. **Name the cliché, then ban it** (denial prompting, [Lu et al. 2024](https://arxiv.org/abs/2407.09007v2)).
4. **Inject a random or unrelated stimulus**. Random context maximised judged novelty ([Wong et al., ICCC 2026](https://computationalcreativity.net/iccc26/papers/ICCC26_paper_171.pdf)).
5. **Generate many, deduplicate hard, select by pairwise judging.** Expect most raw ideas to be duplicates: 4,000 LLM ideas held about 200 unique ones ([Si et al.](https://arxiv.org/html/2409.04109v1)).

**What does not work well.** Absolute 1 to 10 "creativity" scores from an LLM do not track experts ([Chakrabarty et al.](https://arxiv.org/abs/2309.14556v2), [Tutone et al. 2026](https://arxiv.org/abs/2608.23705)). Same-model self-critique stalls ([Liang et al.](https://arxiv.org/abs/2305.19118v1)). Open group discussion between agents can homogenise ideas ([Li et al. 2026](https://arxiv.org/abs/2601.08003)). Unbounded novelty produces ideas that fail the brief ([Wenger and Kenett coverage](https://www.psypost.org/scientists-tested-the-creativity-of-ai-models-and-the-results-were-surprisingly-homogeneous/)).

**What humans do that we should copy.** Professionals separate divergence from convergence ([Design Council](https://www.designcouncil.org.uk/our-resources/the-double-diamond/history-of-the-double-diamond/)). They compress the brief to one proposition ([Milanote brief template](https://milanote.com/templates/creative-briefs/advertising-brief)). They sketch visual metaphors before they illustrate ([Kurzgesagt](https://kurzgesagt.org/youtube/)). They hunt for "one clear thought" before designing ([Corum, NYT](https://style.org/stdp3/)). They prove the look with styleframes before animating ([School of Motion](https://www.schoolofmotion.com/blog/guide-completing-motion-design-project)). They take candid notes from peers who have no authority ([Pixar Braintrust](https://www.fastcompany.com/3027135/inside-the-pixar-braintrust)).

### Top recommendations

1. **Add a separate concept stage** before the script. Its output is one controlling visual idea, not a topic angle.
2. **Generate the cliché set first, on purpose.** Fresh subagents with a plain prompt produce "the version every account would make". That set becomes the ban list and the novelty baseline.
3. **Run 4 independent concept generators**, each with its own lens, persona, device cards and random stimulus. Each returns 5 tail-sampled concepts. Never let them see each other's ideas before the pool closes.
4. **Gate on "not the cliché" with binary checks, rank with pairwise judging.** Use a cross-vendor judge, swap positions, and judge originality only together with truth fit and clarity.
5. **Build a device library, not an exemplar gallery.** Store abstract visual devices (scale reveal, controlling metaphor, match cut, transformation, character POV) tagged by the explanatory job they do. Concrete exemplars cause fixation.
6. **Prove the winner with 3 keyframes** (hook, peak, end) before the storyboard. Judge those stills against reference frames.
7. **Calibrate with the owner.** Collect 30 or more owner picks on concept pairs. Keep only judge criteria that agree with the owner.

### What the prototype already does, and the gaps

`instagram-post-creator/studio/references/angle.md` already asks for 5 pitches, at least 2 "unlikely", a silhouette check and a novelty check against past runs. That is a good base. The gaps (inferred from the file):
- One context writes all 5 pitches, so they share the same fixation ([Deng et al.](https://arxiv.org/abs/2602.20408)).
- No explicit cliché set. "Unlikely" is self-assessed by the model that holds the typical prior.
- The same model scores its own pitches on 1 to 5 scales. Self-preference ([Panickssery et al.](https://arxiv.org/abs/2404.13076v1)) and weak absolute creativity scoring both apply.
- "Visual world" is one field among seven. In the best explainers it is the core of the concept.
- The visual thesis arrives late, in `storyboard.md`, after the script is locked.

---

## 1. Why LLM output is generic

### 1.1 What is known

| Finding | Evidence | What it means for us |
|---|---|---|
| **Preference tuning cuts output diversity.** RLHF generalises better than SFT but produces less diverse output. | [Kirk et al., ICLR 2024](https://arxiv.org/abs/2310.06452v3) | The chat models users run are the narrowed ones. |
| **Typicality bias in preference data causes mode collapse.** Raters prefer familiar text, so even a perfect reward model would push toward the typical. | [Zhang et al., Verbalized Sampling, ICML 2026](https://arxiv.org/abs/2510.01171v3) | The bias is not a bug we can prompt away fully. We must route around it. |
| **Alignment cuts linguistic novelty.** Professional authors' Creativity Index is 66.2% higher than LLMs'. Alignment lowers the index by 30.1% on average. | [Lu et al., ICLR 2025](https://arxiv.org/abs/2410.04265) | Same direction at the level of phrasing. |
| **Base models are more original, aligned models more pleasant.** Aligned 70B models pick "7" for random numbers. Human judges rated base-model poems more original. | [West and Potts 2025](https://arxiv.org/html/2505.00047v2) | We have no base model in the user's harness. |
| **Intra-model repetition and inter-model homogeneity** across 26K open-ended prompts ("Artificial Hivemind"). | [Jiang et al., NeurIPS 2025 D&B oral](https://arxiv.org/abs/2510.22954) | A second vendor adds less diversity than one would hope. |
| **The Hivemind evidence is weaker than claimed.** The flagship example was unrepresentative. A residual effect survives. Simple prompting reduces measured homogeneity. | [Schaeffer et al. 2026](https://arxiv.org/abs/2609.33936) | Prompting does help. Treat the size of the problem as uncertain. |
| **LLMs are homogeneously creative.** A single LLM answer is as creative as the average human's, but the population of LLM answers is far less varied. Forcing diversity produced answers that failed the task. | [Wenger and Kenett, arXiv](https://arxiv.org/abs/2501.19361v1); [coverage of the PNAS Nexus version](https://www.psypost.org/scientists-tested-the-creativity-of-ai-models-and-the-results-were-surprisingly-homogeneous/) | Each concept looks fine alone. Across users they all look the same. Novelty must stay tied to the brief. |
| **State-of-the-art models generate less diversity than humans. Larger models in a family are often less diverse.** | [NoveltyBench, Zhang et al., COLM 2025](https://arxiv.org/abs/2504.05228) | A stronger model is not a fix. |
| **LLM plots repeat across generations.** Human stories score higher on "Sui Generis" uniqueness. | [Xu et al., PNAS 2025](https://arxiv.org/abs/2501.00273) | Also gives us a metric (see §4). |
| **Two causes of low diversity:** LLMs merge all perspectives into one distribution, and one session fixates on its early outputs. Personas help partitioning but amplify fixation. Chain-of-thought reduces fixation. Both together gave the highest diversity, above humans. | [Deng, Brucks and Toubia 2026](https://arxiv.org/abs/2602.20408) | The clearest design guide we have: separate contexts, personas, stepwise ideation. |
| **Scale-up hits duplicates fast.** Of 4,000 generated research ideas per topic, about 5% (200) were non-duplicates. Experts still rated the AI ideas more novel than human ones. | [Si, Yang and Hashimoto, ICLR 2025](https://arxiv.org/html/2409.04109v1) | Quantity helps, then saturates. Deduplication is required. |

### 1.2 Homogenisation across users

| Study | Result |
|---|---|
| [Doshi and Hauser, Science Advances 2024](https://pubmed.ncbi.nlm.nih.gov/38996021/) | AI ideas made each writer's story more creative, but the stories became more similar to each other. |
| [Padmakumar and He, ICLR 2024](https://arxiv.org/abs/2309.05196) | Essays co-written with InstructGPT lost diversity. Essays with base GPT-3 did not. The cause was the tuned model's less varied text. |
| [Anderson, Shah and Kreminski, C&C 2024](https://arxiv.org/abs/2402.01536v2) | ChatGPT raised fluency but homogenised ideas at the group level. Showing users what the model tends to suggest may help them resist it. |

**Why this matters for a product (inferred).** Our plugin is the same model, prompt and pipeline for every user. Without countermeasures, every user's "Christmas" reel converges on one concept. The Anderson finding suggests the remedy we propose: show the model what it tends to produce, then forbid it.

### 1.3 Creativity benchmarks

| Benchmark | What it tests | Headline |
|---|---|---|
| [TTCW, Chakrabarty et al., CHI 2024](https://arxiv.org/abs/2309.14556v2) | 14 binary Torrance-style tests on stories | LLM stories passed far fewer tests than expert stories (9% of tests for ChatGPT, up to 30% for Claude). LLM judges did not correlate with experts. |
| [NoveltyBench](https://arxiv.org/abs/2504.05228) | Distinct, useful answers across repeated samples | All 20 models far below humans. |
| [NeoCoder, Lu et al., NAACL 2025](https://arxiv.org/abs/2407.09007v2) | Novel and correct code under denial constraints | GPT-4 short of human creativity. MCTS and self-correction gave no significant gain. |
| [CS4, Atmakuru et al.](https://arxiv.org/abs/2410.04197v1) | Story quality as constraints grow to 39 | Models degrade as constraints become very specific. |
| [Creativity Index](https://arxiv.org/abs/2410.04265) | Novelty against web text | Humans 66.2% higher. But [91% of top-quartile n-gram-novel expressions were not judged creative by experts](https://arxiv.org/abs/2509.22641). |

---

## 2. Techniques that increase originality

"Harness" means: works when the model is the user's Claude Code or Codex session, where we control prompts, files, subagents and (through T3) other vendors, but not sampling parameters. The Agent tool exposes model and effort, not temperature (inferred from this session's tool schema; Codex not checked).

| # | Technique | Evidence | Effect size reported | Cost | Harness? |
|---|---|---|---|---|---|
| 1 | **Verbalized sampling (VS).** "Generate 5 responses with their probabilities", optionally "each below 0.10". | [Zhang et al.](https://arxiv.org/abs/2510.01171v3); [prompt and threshold details](https://arxiv.org/html/2510.01171v2) | Diversity 1.6 to 2.1x in creative writing. Human-rated diversity up about 26% on poems (2.39 vs 1.90 on a 1 to 4 scale). Lower threshold, more diversity. More capable models gain more. VS-CoT keeps quality high. | 1 call per 5 ideas | **Yes.** Pure prompt. |
| 2 | **Stepwise ideation (CoT):** list short ideas, then make each bolder and more distinct. | [Meincke, Mollick and Terwiesch 2024](https://arxiv.org/abs/2402.01727) | Highest diversity of all prompts tested, close to human groups. Numbers in full paper (not checked). | Low | **Yes** |
| 3 | **Persona plus CoT** (personas of ordinary, specific people). | [Deng et al. 2026](https://arxiv.org/abs/2602.20408) | Combined method gave the highest diversity, above humans. Persona alone amplified fixation. | Low | **Yes** |
| 4 | **Independent contexts** (separate subagents, no shared history). | Fixation mechanism in [Deng et al.](https://arxiv.org/abs/2602.20408); human nominal groups beat interacting groups, mostly from production blocking ([Diehl and Stroebe 1987](https://homepages.se.edu/cvonbergen/files/2013/01/Productivity-Loss-In-Brainstorming_Toward-the-Solution-of-a-Riddle.pdf)) | Not measured for LLM concepts (inferred benefit). | 1 subagent each | **Yes.** Our main lever. |
| 5 | **Cliché listing and denial.** Name the default answer, then forbid its elements. | Denial prompting in [NeoCoder](https://arxiv.org/abs/2407.09007v2); awareness of model tendencies in [Anderson et al.](https://arxiv.org/abs/2402.01536v2); token-level banning in [Antislop](https://arxiv.org/abs/2510.15061) | NeoCoder forces new techniques per round but reports no single uplift number for this. Antislop: sampler suppresses 8,000+ patterns at a 69 to 96% throughput cost. | Low | **Prompt ban: yes. Sampler: no.** |
| 6 | **Constraint injection** (a format, a forbidden element, a required device). | Humans: constraints raised creativity and the effect carried over after the rules were lifted (Haught-Tromp, "Green Eggs and Ham hypothesis", PACA; [Big Think coverage](https://bigthink.com/mind-brain/why-imposing-restrictions-can-actually-boost-creativity/), effect sizes not checked); LLMs degrade with many specific constraints ([CS4](https://arxiv.org/abs/2410.04197v1)) | Not quantified for LLM concepts. | Low | **Yes.** Use 1 or 2 constraints, not 20 (inferred). |
| 7 | **Random or unrelated stimulus** (a random word, object or Oblique Strategy). | [Wong et al., ICCC 2026](https://computationalcreativity.net/iccc26/papers/ICCC26_paper_171.pdf): random context maximised judged novelty; unrelated context raised categorical flexibility; no context type improved every metric. Oblique Strategies method: draw a card and follow it or let it lead elsewhere ([Kevin Kelly](https://kk.org/cooltools/?p=8)) | Direction-specific, not a uniform boost. | Low | **Yes** |
| 8 | **Analogy and conceptual blending.** Map the topic's mechanism onto another domain; blend two objects through a shared attribute. | Analogies retrieved by purpose and mechanism raised creative ideas ([Hope et al., KDD 2017](https://arxiv.org/pdf/1706.05585v1.pdf)). Near sources were more often shortlisted by experts than far ones ([Chan, Dow and Schunn](https://www.lrdc.pitt.edu/Schunn/papers/Chan-Dow-Schun-desstudies-nearfar-inpress.pdf)). LLM plus image model visual blends lowered load and raised metaphorical richness ([Creative Blends, CHI 2025](https://arxiv.org/abs/2502.16062)). LLM visual elaboration of metaphors with CoT ([I Spy a Metaphor](https://arxiv.org/abs/2305.14724v2)). A blending framework improved VLM creative output ([Peng et al.](https://arxiv.org/abs/2504.13120v1)) | Mixed on distance: generate both near and far. | Low | **Yes** |
| 9 | **Generate many, then select.** | Summers-Stay, Voss and Lukin, "Brainstorm, then select" (AAAI-23 workshop), as described in [Creative Beam Search](https://arxiv.org/html/2405.00099v3) (original not opened); [Girotra et al.](https://mackinstitute-wharton.relayto.com/e/ideas-are-dimes-a-dozen-large-language-models-for-idea-generation-in-innovation-je5os6xrtbnsj) (unverified figures: AI ideas 6 to 9% higher purchase intent, per a secondary summary); saturation in [Si et al.](https://arxiv.org/html/2409.04109v1) | Gains depend on the selector. | Linear in N | **Yes** |
| 10 | **Multi-agent discussion with role-play.** | [LLM Discussion](https://arxiv.org/abs/2405.06373) beat single-LLM baselines on 4 creativity tests. But multi-agent setups can homogenise; independent revision with targeted peer feedback preserved diversity ([LLM Review 2026](https://arxiv.org/abs/2601.08003)) | Numbers not checked. | High | **Yes**, but keep agents isolated until the pool closes. |
| 11 | **Evolutionary / quality-diversity search.** LLM mutates and scores ideas across a niche grid. | [QDAIF, Bradley et al., ICLR 2024](https://arxiv.org/abs/2310.13032v4): better coverage of high-quality samples than non-QD controls | Coverage gain, domain-dependent. | High | **Possible** as a loop of subagents (inferred). Too slow for every reel. |
| 12 | **Tree search over ideas.** | [Tree of Thoughts](https://arxiv.org/abs/2305.10601): creative-writing coherence 7.56 vs 6.93 (CoT), GPT-4 judged. NeoCoder found no creativity gain from MCTS. | Helps coherence, not originality. | High | Yes, low value |
| 13 | **Critique and revise.** | [Self-Refine](https://arxiv.org/abs/2303.17651v2): about 20% absolute average gain across 7 tasks (not creativity-specific). Self-reflection stalls once the model is confident ("degeneration of thought", [Liang et al.](https://arxiv.org/abs/2305.19118v1)) | Real, but for polish. | 1 to 2 calls per round | **Yes.** Use a different model as critic. |
| 14 | **Intent-factored generation.** Sample a short intent at high temperature, then the full answer at low temperature. | [Ahmed et al., ICML 2025](https://arxiv.org/abs/2506.09659v1) | Higher semantic diversity, slight pass@1 drop. | Low | **Partly.** No temperature control, but the structure (concept loglines first, elaboration later) carries over (inferred). |
| 15 | **Temperature.** | [Peeperkorn et al., ICCC 2024](https://arxiv.org/abs/2405.00492v1): weak link to novelty, moderate negative link to coherence | Small | Free | **No** |
| 16 | **Min-p sampling.** | [Nguyen et al., ICLR 2025](https://arxiv.org/abs/2407.01082) | Better quality and diversity than top-p at high temperature | Free | **No** |
| 17 | **Cross-vendor generators** (Codex, Gemini via T3). | Inter-model homogeneity is real but smaller than claimed ([Jiang et al.](https://arxiv.org/abs/2510.22954), [Schaeffer et al.](https://arxiv.org/abs/2609.33936)) | Unknown | Medium | **Yes.** Worth one seat, not a fix. |

**Reading the table (inferred).** The cheap, strong levers are 1 to 8. They are all prompt or context changes. Combine them in independent subagents. Spend the expensive budget on selection and on proving the winner visually, not on long debates.

---

## 3. How human creative professionals generate concepts

### 3.1 Process models

| Source | Steps and artifacts | Critique ritual |
|---|---|---|
| **James Webb Young, *A Technique for Producing Ideas* (1939/1940)** | Gather raw material; digest it; step away; the idea appears; develop and test it. ([Farnam Street](https://fs.blog/2013/09/a-technique-for-producing-ideas/), [James Clear](https://jamesclear.com/five-step-creative-process)) | The last step is shaping the idea under real criticism. |
| **Ad agency creative team** | A copywriter and an art director work as a pair, credited to Bernbach at DDB from 1949 ([Wikipedia](https://en.wikipedia.org/wiki/William_Bernbach), [Print](https://www.printmag.com/featured/legends-in-advertising-bill-bernbach/)). They work from a **creative brief** whose core is a short, surprising **single-minded proposition** ([Milanote](https://milanote.com/templates/creative-briefs/advertising-brief)). | Work goes through internal reviews. "Kill your darlings" comes from Quiller-Couch's 1914 lectures: write the fine thing, then cut it ([Slate](https://www.slate.com/blogs/browbeat/2013/10/18/_kill_your_darlings_writing_advice_what_writer_really_said_to_murder_your.html)). |
| **Design thinking: Double Diamond** | Discover, Define (converge on the problem), Develop, Deliver (converge on the answer). Two rounds of diverge then converge. ([Design Council](https://www.designcouncil.org.uk/our-resources/the-double-diamond/history-of-the-double-diamond/)) | Iterative testing in Deliver. |
| **Brainstorming research** | Interacting groups produce fewer ideas than the same people working alone, mostly because of production blocking ([Diehl and Stroebe](https://homepages.se.edu/cvonbergen/files/2013/01/Productivity-Loss-In-Brainstorming_Toward-the-Solution-of-a-Riddle.pdf)). Later ideas are more original than early ones (serial order effect, [Beaty and Silvia 2012](https://beatylab.la.psu.edu/files/2020/08/2012_Beaty_PACA.pdf)), though a 2024 follow-up titled "'Robust' but Tiny" questions its size (unverified, from a search snippet; [link as indexed](https://www.mdpi.com/2079-3200/14/6/100)). | Generate alone, pool, then discuss. |
| **Pixar Braintrust** | Peers watch a work in progress and give notes. | The group has no authority. The director decides. Candor is the rule. ([Fast Company excerpt](https://www.fastcompany.com/3027135/inside-the-pixar-braintrust), [Stanford eCorner](https://stvp.stanford.edu/clips/inside-the-braintrust)) |
| **Motion design studio** | Brief, then mood board, then **styleframes** (a few finished stills that fix the look), then storyboard and design boards, then **animatic** (boards on a timeline with the voiceover), then animation ([School of Motion](https://www.schoolofmotion.com/blog/guide-completing-motion-design-project), [Milanote styleframes](https://www.milanote.com/guide/motion-design-style-frames)). Decisions move to the cheapest stage that can make them ([Art of Styleframe](https://artofstyleframe.com/blog/motion-graphics-production-workflow/)). | Show several style variations of the same scene side by side and pick one ([Milanote](https://www.milanote.com/guide/motion-design-style-frames)). |
| **Kurzgesagt** | Research from books and papers, expert checks, a source sheet; about a dozen script drafts; **sketch the visual metaphors for each scene**, then illustrate; voiceover sets the animation timing; custom music ([Kurzgesagt](https://kurzgesagt.org/youtube/)). About 1,200 hours per video ([Kottke](https://kottke.org/20/02/how-to-make-a-kurzgesagt-video-in-just-1200-hours)). | Expert review of facts; script rewrites. |
| **NYT graphics (Jonathan Corum)** | Sketch before designing. Sketches are "not commitments". Find "that one clear thought" before starting. "Design for someone else." "Visualization alone is not explanation." ([style.org](https://style.org/stdp3/)) | Self-critique against the reader's confusion. |
| **The Pudding** | Each person keeps an idea backlog and pitches weekly. The team vets data and interest. A good story has a thesis that invites debate. Many ideas are killed in production. ([Storybench](https://www.storybench.org/?p=8613), [Pudding process](https://pudding.cool/process/pivot-continue-down/)) (partly from snippets, unverified) | Team vetting of pitches. |
| **Vox video** | Early Vox video gave one person the whole video from pitch to publication ([Nieman Lab 2016](https://www.niemanlab.org/?p=124626), unverified, from a snippet). Joss Fong: a video has to justify being a video ([Video Consortium](https://videoconsortium.org/mag/rough-cut-podcast-s6ep4), unverified wording). | Not documented in sources I could open. |
| **Phil Edwards (ex-Vox)** | Hunts "random things that people get worked up about but aren't curious about". Finds a "Rosetta stone" source. Writes the script around the visuals he collects. Tests thumbnail and headline with a creator group before making. ([The Explainers](https://theexplainers.substack.com/p/making-the-trivialnontrivial-how)) | Pre-production pitch test with peers. |
| **Johnny Harris** | Writes with a visual idea in mind first; maps built in After Effects with GEOlayers ([aescripts](https://aescripts.com/learn/how-johnny-harris-makes-maps), [Medium summary](https://medium.com/@LMK_writing/how-johnny-harris-mastered-visual-storytelling-on-youtube-343ddf9160ec)) (secondary, unverified) | Not documented. |

I found no primary process source for The Economist's or Polymatter's explainer teams. I do not make claims about them.

**Pattern across all of them (inferred).**
1. A brief compressed to one proposition.
2. Wide, private divergence. Many ideas, most killed.
3. One controlling visual idea chosen before production ("one clear thought", "visual metaphors per scene").
4. Cheap proof of the look (sketch, styleframe) before expensive work.
5. Peer critique with candor and without authority.
6. The visual idea drives the script, not the reverse (Edwards, Harris, Kurzgesagt).

The prototype does the reverse on point 6: it locks the script, then designs frames.

### 3.2 What makes their explainers exceptional: visual devices

| Device | What it does | Example with source |
|---|---|---|
| **Controlling metaphor** | One source domain carries the whole explanation. Every new fact is a new element in that world. | Kurzgesagt's immune system as an army with guards, soldiers, intelligence and weapons production ([Science.org.au](https://curious.science.org.au/video/immune-system-explained)); cancer as a city invasion ([Laughing Squid](https://laughingsquid.com/how-cancer-overruns-body/)). |
| **Single visual currency** | One unit repeats so quantities become felt. | Halloran's stick figure in *The Fallen of World War II*: "Bar charts are great for showing relative scale, but they can feel disconnected from what it is they represent" ([American University](https://edspace.american.edu/visualwar/?p=185)). |
| **Scale reveal** | A continuous zoom or comparison makes size legible. | Eames, *Powers of Ten* (1977): the frame grows tenfold every 10 seconds ([NASA](https://science.nasa.gov/?p=1230467), [Wikipedia](https://en.wikipedia.org/wiki/Powers_of_Ten_(film))). Halloran compares deaths across countries and wars ([American University](https://edspace.american.edu/visualwar/?p=185)). |
| **Match cut / graphic match** | Two shots share a shape, so the cut states a link. | Bone to satellite in *2001* ([StudioBinder](https://www.studiobinder.com/blog/match-cut/), [Bordwell](https://www.davidbordwell.net/blog/2011/05/25/graphic-content-ahead/)). |
| **Character POV** | A cell, coin or voter becomes a character with a goal. | Kurzgesagt's macrophages as guard cells ([Gigazine summary](https://gigazine.net/gsc_news/en/20210811-how-immune-system-works)). |
| **Colour as code** | A consistent colour system tells roles apart. | Kurzgesagt colours cells by job, as described in a search snippet about the immune video (unverified; [video page](https://curious.science.org.au/video/immune-system-explained)). |
| **Visual blend** | Two objects merge through a shared attribute to stand for an abstract idea. | [Creative Blends, CHI 2025](https://arxiv.org/abs/2502.16062). |
| **Unexpected physical medium** | A hand-made, surprising material makes a dry topic memorable. | Edwards draws shapes with barbecue sauce on kraft paper ([The Explainers](https://theexplainers.substack.com/p/making-the-trivialnontrivial-how)). |
| **Transformation** | One object morphs into the next idea, so the cause links to the effect. | No single source found; this is common motion-design practice (inferred). |

**Rule from the evidence (inferred):** an exceptional explainer has one visual world with its own rules. The devices above all serve that world. A reel of unrelated good-looking frames is the "flat infographic" failure the owner saw.

---

## 4. Judging creativity

### 4.1 Methods and how far to trust them

| Method | What it measures | Reliability evidence | Use to gate? |
|---|---|---|---|
| **Torrance dimensions** (fluency, flexibility, originality, elaboration) | Divergent thinking | TTCW turned them into 14 binary tests. Experts agreed moderately per test, better in aggregate. LLM judges did not correlate with experts ([Chakrabarty et al.](https://arxiv.org/abs/2309.14556v2)). | Use as **pool metrics** (how many distinct ideas, how many categories). Not as a quality score. |
| **Consensual Assessment Technique** | Experts rate products relative to each other, without justifying | Inter-rater reliability usually .80 to .90 with domain experts; non-experts agree poorly and miss expert ratings ([Baer, Kaufman and Gentile](https://www.rider.edu/sites/default/files/2024-05/baerkkaufmangentile.pdf), [Cseh and Jeffries critique](https://knowledge.lancashire.ac.uk/id/eprint/28402/1/28402%20CsehJeffries_A%20scattered%20CAT%20A%20critical%20evaluation%20of%20the%20Consensual%20Assessment%20Technique%20for%20creativity%20research.pdf)) | Copy the shape: **relative** judgments, several judges, owner as the domain expert. |
| **LLM judge, absolute scores** | "Rate creativity 1 to 10" | LLM judges favour AI text and track elaboration, not surprise ([Tutone et al. 2026](https://arxiv.org/abs/2608.23705)). Unstable under small prompt changes ([Lu et al., EACL 2026](https://arxiv.org/abs/2508.05470)). GPT-4 rated ideas more novel than experts did; agreement was better on usefulness than novelty ([Kränzle et al. 2025](https://onlinelibrary.wiley.com/doi/full/10.1111/caim.70007)). Originality scores reward style ([NeurIPS 2025 Creative AI](https://proceedings.neurips.cc/paper_files/paper/2025/file/f57ace8683d1262c7cb5141234a86d41-Paper-Creative_AI_Track.pdf)). | **No.** |
| **LLM judge, pairwise** | "Which of A and B is more X" | Best off-the-shelf judge 73% agreement with humans on story pairs; trained reward models 78% ([LitBench, EACL 2026](https://arxiv.org/abs/2507.00769v1)). Position bias and self-preference apply (`COMPETITORS-AND-TOOLS.md` §3.2; [Panickssery et al.](https://arxiv.org/abs/2404.13076v1)). | **Yes, as a ranker.** Swap order, use a cross-vendor judge, require agreement. |
| **LLM judge, binary "is this the same idea as X?"** | Functional equivalence | NoveltyBench counts distinct answers by grouping equivalent ones ([Zhang et al.](https://arxiv.org/abs/2504.05228); grouping method not checked, unverified). LLM-as-judge novelty aligned with expert writers better than n-gram metrics ([Saakyan et al.](https://arxiv.org/abs/2509.22641)). | **Yes.** A narrow binary question is more reliable than an open score (inferred). |
| **Embedding or semantic distance** | Distance from the prompt or from other answers | SemDis predicts human creativity ratings on divergent tasks ([Beaty and Johnson 2021](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8062332/)). Fine-tuned LLM scoring reached r = .81 with humans ([Ocsai](https://openscoring.du.edu/research), unverified against the paper). N-gram novelty is mostly not creativity ([Saakyan et al.](https://arxiv.org/abs/2509.22641)). | **Only for deduplication** and distance from the cliché set. Not for quality. |
| **Sui Generis (self-typicality)** | How often the model itself regenerates an element | Correlates moderately with human surprise ratings ([Xu et al., PNAS](https://arxiv.org/abs/2501.00273)) | **Yes**, as the cliché test: if fresh default runs produce it, it is not original. |
| **Personalised judge** | A judge adapted to one rater's taste | Stronger alignment on TTCW dimensions ([Curiosity-driven judge](https://arxiv.org/abs/2510.05135)) | Later: adapt to the owner's picks. |

### 4.2 What to judge: originality is not enough

Advertising research finds robust positive effects of creativity on ad effectiveness, from two dimensions: **originality** and **appropriateness** ([Rosengren et al., Journal of Marketing 2020, 878 effect sizes](https://ama.org/2020/08/05/a-meta-analysis-of-when-and-how-advertising-creativity-works)). Forced LLM novelty breaks the brief ([Wenger and Kenett](https://www.psypost.org/scientists-tested-the-creativity-of-ai-models-and-the-results-were-surprisingly-homogeneous/)). So every gate pairs "not obvious" with "true and clear".

Proposed concept criteria (inferred from the sources above):

| Criterion | Question | Type |
|---|---|---|
| Not the cliché | Is the core idea the same as any item in the cliché set? | Binary, hard gate |
| Truth fit | Does every claim the concept implies hold in the research ledger? | Binary, hard gate |
| One controlling idea | Can the concept be stated as one visual world in one sentence? | Binary, hard gate |
| Explains, not decorates | Does the device show something the voice cannot (scale, mechanism, comparison, change)? | Pairwise |
| Surprise with recognition | Would a viewer say "I never thought of it that way" and still get it in 2 s? | Pairwise |
| Stop power | Is frame 1 strange or specific enough to stop a thumb? | Pairwise |
| Makeability | Can the illustration layer and HyperFrames build it in 30 to 60 s? | Binary, hard gate |

### 4.3 What is reliable enough to gate a pipeline

- **Hard gates:** binary checks only. Cliché match, truth fit, one-sentence world, makeability. Each is a narrow question with a checkable answer (inferred).
- **Ranking:** pairwise, cross-vendor, both orders, ties allowed. With 73% best-case agreement ([LitBench](https://arxiv.org/abs/2507.00769v1)), the judge picks a strong set, not the single best. When the top two are close, show both to the owner in collaborative mode.
- **Never** gate on an absolute creativity score.
- **Calibrate.** Collect owner choices on 30 or more concept pairs. Keep criteria where judge and owner agree at least about 70% (threshold inferred, same as `COMPETITORS-AND-TOOLS.md` §3.4).

---

## 5. Encoding taste

### 5.1 Options

| Option | Evidence | Risk | Verdict |
|---|---|---|---|
| **Concrete exemplar gallery** (finished reels or frames in the prompt) | Designers shown examples copy their features, even flawed ones ([Jansson and Smith 1991, review](https://core.ac.uk/download/226941218.pdf)). AI image support raised fixation and lowered fluency, variety and originality ([Wadinambiarachchi et al., CHI 2024](https://arxiv.org/abs/2403.11164)). Telling people to avoid the example removed fixation in one replication ([Chrysikou](https://escholarship.org/content/qt7d90q4p8/qt7d90q4p8.pdf?t=os5l2h)). | Fixation, sameness | Use only in the **judge**, as reference reels. Keep them out of the generators. |
| **Device library (swipe file of mechanisms)** | Retrieval by purpose and mechanism raised creative ideas ([Hope et al.](https://arxiv.org/pdf/1706.05585v1.pdf)). Recombining extracted reference keywords helped designers ([CreativeConnect, CHI 2024](https://arxiv.org/abs/2312.11949)). | Over-used devices become new clichés | **Core.** Abstract cards, tagged by explanatory job. Track use per brand. |
| **Design-space dimensions** | Generating dimensions first, then values, widened exploration ([Luminate, CHI 2024](https://arxiv.org/abs/2310.12953)) | Low | **Yes.** Give each generator a different dimension slice. |
| **Visual blend pipeline** | Knowledge base plus LLM maps abstract ideas to concrete objects, then blends them ([Creative Blends](https://arxiv.org/abs/2502.16062)) | Blends can be hard to read | **Yes** for hook frames. |
| **Style packs** | Covered in `COMPETITORS-AND-TOOLS.md` §2.9 (locked style reference plus cast) | Style is not concept | Keep separate from concept. |
| **Preference memory** | Personalised judges align better ([Curiosity-driven judge](https://arxiv.org/abs/2510.05135)). Trained reward models beat off-the-shelf judges ([LitBench](https://arxiv.org/abs/2507.00769v1)). | Needs data | Log every owner pick now. Use it for calibration and few-shot judge context. |

### 5.2 The device card (format, inferred)

Each card describes a mechanism, not a finished look:
- **Name:** Scale reveal.
- **Explanatory job:** make a size, count or ratio felt.
- **Topic types:** numbers too big to feel, comparisons, budgets, populations, distances.
- **Mechanism:** a familiar unit at the start; a continuous zoom or a repeat that grows until the unit is tiny.
- **HyperFrames build:** camera scale tween on a nested group; counters on word timings; registry blocks if any match.
- **Failure modes:** a unit the audience does not know; a zoom with no landmarks.
- **Real reference:** *Powers of Ten*; *The Fallen of World War II* (with links).
- **Last used:** brand and date, so the novelty check can rotate devices.

Seed list (from §3.2, inferred): controlling metaphor, single visual currency, scale reveal, match cut, transformation, character POV, colour as code, visual blend, unexpected physical medium, map zoom from world to street, before and after split, counter-intuitive reveal (show the assumed answer, then break it), the object's own journey, one frame that keeps filling up.

### 5.3 Retrieval per topic type (inferred)

Classify the topic by what the viewer must understand, then retrieve 3 to 5 cards per generator:

| What must be understood | Candidate devices |
|---|---|
| A quantity or scale | Scale reveal, single visual currency, frame that fills up |
| A process or mechanism | Controlling metaphor, character POV, object's journey |
| A change over time | Transformation, match cut across eras, before and after |
| A place or border | Map zoom, controlling metaphor of territory |
| A rule or law (e.g. delimitation) | Controlling metaphor, character POV of one affected voter, counter-intuitive reveal |
| A ritual or cultural topic (e.g. Christmas) | Object's journey, counter-intuitive reveal, unexpected medium, origin match cut |

Give different generators different cards. Two generators with the same cards repeat each other.

---

## A proposed creative-concept stage

This stage runs after research and before the script. It replaces the pitch round in `angle.md`. Its output is `CONCEPT.md`: one controlling visual idea, proven with 3 keyframes. The script is then written to serve that idea.

### Step 0. Brief (main agent, 1 call)

- **Artifact:** `BRIEF-CONCEPT.md`.
- **Contents:** audience; the single-minded proposition (the one thing the viewer must leave with); the 3 to 5 must-say facts from the research ledger; what must be understood (quantity, process, change, place, rule, ritual); length; brand limits.
- **Gate:** the proposition fits in one sentence of 15 words or fewer. Every fact has a ledger id.

### Step 1. Cliché set (3 fresh subagents, cheap model)

- Each subagent gets only the topic and the plain request: "Describe the visual concept for a 45 s vertical explainer on this topic." No other guidance.
- A fourth prompt asks one subagent: "List the 10 images, metaphors and structures any explainer account would use for this topic."
- **Artifact:** `CLICHES.md`: the default concepts, plus a ban list of their core elements (for Christmas: tree, Santa, snow, gift boxes, countdown calendar; for delimitation: seat bar chart, India map coloured by state, parliament building).
- **Why:** this is a Sui Generis style baseline ([Xu et al.](https://arxiv.org/abs/2501.00273)) and the awareness remedy from [Anderson et al.](https://arxiv.org/abs/2402.01536v2).

### Step 2. Divergence (4 isolated generators)

Run 4 subagents in parallel. One seat may be Codex or Gemini through T3 for vendor variety. Each gets:
- the brief and `CLICHES.md`, with the instruction: "Any concept whose core is on the ban list is rejected."
- a **lens**, different per generator: (a) controlling metaphor from another domain, (b) one character's point of view, (c) scale and quantity, (d) a counter-intuitive reveal or history.
- a **persona** of an ordinary, specific person who would explain this topic well (a railway signalman, a wedding caterer, a school geography teacher). Persona plus stepwise ideation ([Deng et al.](https://arxiv.org/abs/2602.20408)).
- 3 to 5 **device cards** retrieved for the topic type, different per generator.
- one **random stimulus** (a random object or an Oblique Strategy card) ([Wong et al.](https://computationalcreativity.net/iccc26/papers/ICCC26_paper_171.pdf)).
- one **constraint** (for example "no text on screen for the first 3 s" or "one object only, transformed 5 times").

Each generator works in steps:
1. Write 8 one-line concept loglines fast.
2. Make each bolder and more distinct from the others ([Meincke et al.](https://arxiv.org/abs/2402.01727)).
3. Return the 5 best in verbalized-sampling form, each with a probability, all from the tail (probability below 0.10) ([Zhang et al.](https://arxiv.org/html/2510.01171v2)).

Each concept card holds: logline; controlling visual world in one sentence; the device used; the hook frame; the peak frame (the scale reveal or transformation); the end frame that echoes the hook; which must-say facts it carries; one line on why it is not the cliché.

- **Artifact:** `concepts/G1.md` to `G4.md`, 20 concepts.
- **Rule:** generators never see each other's output (production blocking, [Diehl and Stroebe](https://homepages.se.edu/cvonbergen/files/2013/01/Productivity-Loss-In-Brainstorming_Toward-the-Solution-of-a-Riddle.pdf); homogenisation, [Li et al.](https://arxiv.org/abs/2601.08003)).

### Step 3. Pool, deduplicate and hard gates (1 judge subagent, cross-vendor)

- Cluster the 20 concepts into equivalence classes ("same core idea?"). Keep the best-written member of each class. Record the count of classes as the pool's flexibility score.
- Apply the binary hard gates from §4.2 to each survivor: not the cliché (compared item by item against `CLICHES.md`), truth fit, one-sentence world, makeability.
- **Gate:** at least 6 distinct survivors. If fewer, rerun Step 2 once with the failed elements added to the ban list (denial prompting, [NeoCoder](https://arxiv.org/abs/2407.09007v2)).
- **Artifact:** `concepts/POOL.md` with each kill and its reason.

### Step 4. Pairwise tournament (cross-vendor judge)

- Judge the survivors in pairs on the pairwise criteria from §4.2: explains not decorates, surprise with recognition, stop power.
- Run each pair in both orders. Count a win only when both orders agree.
- Use a judge from a different vendor than the generators that wrote most of the pool ([Panickssery et al.](https://arxiv.org/abs/2404.13076v1)).
- Give the judge the owner's past picks as context once they exist.
- **Artifact:** `concepts/RANKING.md`: top 3 with the judge's one-line reason per win.

### Step 5. Braintrust notes and one revision (2 calls)

- A critic subagent from a different vendor gives notes on the top 2. It has no authority. It must answer: "What is the obvious version of this concept, and is this one still too close?" "Where does the metaphor need decoding?" "Which must-say fact does the world fail to carry?" ([Pixar Braintrust](https://www.fastcompany.com/3027135/inside-the-pixar-braintrust), [Corum](https://style.org/stdp3/)).
- The original generator revises once. One round only: self-reflection stalls after that ([Liang et al.](https://arxiv.org/abs/2305.19118v1)).

### Step 6. Styleframe proof (illustration layer)

- For the top 2 concepts, render 3 still keyframes each: hook, peak, end. Use the style pack and image models from `COMPETITORS-AND-TOOLS.md` §2.9.
- A vision judge compares each concept's 3 frames pairwise against 3 reference frames from the owner's reference reels. Question: "Which is more inventive and clearer at phone size?"
- **Gate:** the winner ties or beats the median reference on inventiveness, and frame 1 reads with sound off.
- **Collaborative mode:** show both concepts' frames to the owner and let them pick. Log the pick.
- **Artifact:** `CONCEPT.md` (the winner's card, revised) plus `concepts/frames/`.

### Step 7. Hand-off

- The script is written to the concept: the visual world sets the order of beats, not the reverse.
- `storyboard.md`'s visual thesis is copied from `CONCEPT.md`, not reinvented.
- The used device and concept go into the brand's history so the next run rotates away from them.

### Budget (inferred)

| Step | Calls | Model tier |
|---|---|---|
| 0 Brief | 1 | parent |
| 1 Cliché set | 3 to 4 | cheap |
| 2 Divergence | 4 | strong, one seat cross-vendor |
| 3 Pool and gates | 1 to 2 | cross-vendor |
| 4 Tournament | about 15 to 20 comparisons, batched into 2 to 4 calls | cross-vendor |
| 5 Notes and revision | 2 | cross-vendor critic, original generator |
| 6 Styleframes | 6 images plus 1 to 2 vision-judge calls | image model, cross-vendor judge |

About 15 to 20 LLM calls and 6 images per reel. This is small next to the render and the reel-level judge.

### What to measure

- **Pool diversity:** distinct classes out of 20. Track per run.
- **Cliché rate:** share of raw concepts killed as cliché. It should fall as the device library grows.
- **Owner agreement:** judge pick vs owner pick on the top 2. Target about 70% or better before running autonomous mode without review (threshold inferred).
- **Repeat rate across users and runs:** embedding similarity of chosen concepts for the same topic. This is the homogenisation check that [Doshi and Hauser](https://pubmed.ncbi.nlm.nih.gov/38996021/) warn about.

### Open questions

1. Which 10 to 20 reference reels set the bar? The judge in Steps 4 and 6 needs them (same open question as `COMPETITORS-AND-TOOLS.md`).
2. Who writes the first 30 device cards? The owner's taste should seed them.
3. Does a cross-vendor generator seat add real diversity for our topics? Measure it with the pool diversity metric before paying for it.
4. Should the tournament see storyboards or only concept cards? Cards are cheaper. Frames are closer to the truth. Test both on 10 topics.
