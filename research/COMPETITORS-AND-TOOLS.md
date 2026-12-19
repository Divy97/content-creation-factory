# Competitors, visual asset tools, quality evaluation, setup and TTS

Research date: 9 Dec 2026. Scope: phase 1 of a Claude Code / Codex plugin that turns a link, video, summary or topic into a 9:16 animated explainer short with designed 2D visuals.

This report builds on `instagram-post-creator/research/REPORT.md` section 2 and `SKILL-DESIGN-STUDY.md` section 4.5. It does not repeat them. Every factual claim has a link. Text marked **(inferred)** is my judgment. Text marked **(unverified)** comes from one secondary source or could not be checked. Prices change often. Check the vendor page before you budget.

A note on quality judgments: I could not watch video samples in this research session. Quality statements about competitors come from their own descriptions, listed styles and reviews. They are labelled as inferred.

---

## Summary

No product today combines all four of our traits: it runs inside the user's coding agent, it researches a topic from several points of view, it makes illustrated 2D scenes with recurring characters, and it speaks Hindi and Gujarati well. The closest products are **Golpo** (YC S25, whiteboard explainers, official MCP server, Claude Code and Codex integrations, from about $2 per minute of video) and **OpenMontage** (open source AGPL, runs inside Claude Code or Codex, an "animated explainer" pipeline, about 45k stars). Golpo is locked to a whiteboard look. OpenMontage is broad but has no published quality evidence. The prototype failed on visuals because it had no illustration source. HTML, CSS and icons can only make infographics. The fix is an **illustration layer**: a locked style reference plus a small recurring cast, generated with a reference-capable image model (Nano Banana Pro or Nano Banana 2, GPT Image 2, Seedream 4.5, or Recraft V4 Styles for SVG), cut into transparent layers, and animated as 2.5D parallax and cutout motion in HyperFrames. Use code (D3, MapLibre, SVG) only for exact data, maps and diagrams. Use image-to-video (Kling 3.0, Seedance 2.0) for at most one or two hero shots per reel. Replace the "ship if no blockers" critic with a **pairwise, cross-vendor judge against a small set of human-picked reference reels**, plus deterministic checks for empty space, variety and motion. For setup, use Claude Code `userConfig` with `sensitive: true` (keychain) and one `setup` command for Codex. One Google AI Studio key can cover images, TTS and the judge. Codex users can generate GPT Image 2 images on their ChatGPT plan with no key. For voice, use Sarvam Bulbul for Hindi and Gujarati, Gemini TTS or ElevenLabs v3 for English, and forced alignment for word timestamps, because none of the TTS APIs gives reliable word timing for Indic text.

---

## 1. Direct competitors

### 1.1 Agent-native tools (MCP servers, Claude Code / Codex plugins, open source agents)

| Product | What it is | Input | Visual style | Indic | Price | Open source | Runs in coding agent |
|---|---|---|---|---|---|---|---|
| **Golpo** (YC S25) | Explainer video API with MCP server | Prompt, document, PDF, slides, script, audio ([YC](https://www.ycombinator.com/companies/golpo)) | Whiteboard and sketch styles: Sketch Classic, Crayon, Sharpie, Chalkboard, Editorial and others ([Golpo MCP guide](https://video.golpoai.com/guide/golpo-ai-mcp-server)) | "44+ languages", Hindi shown in an example; Gujarati not mentioned ([guide](https://video.golpoai.com/guide/golpo-ai-mcp-server)) | API-Only plan $200/month minimum, then $2.00/min falling to $1.20/min at volume ([guide](https://video.golpoai.com/guide/golpo-ai-mcp-server)) | MCP server is MIT; engine is closed ([guide](https://video.golpoai.com/guide/golpo-ai-mcp-server)) | Yes. `uvx golpo-mcp` with an API key, or remote OAuth server ([PyPI](https://pypi.org/project/golpo-mcp/), [search summary](https://video.golpoai.com/guide/connect-golpo-claude-mcp)). YC page lists Claude Code and Codex integrations ([YC](https://www.ycombinator.com/companies/golpo)) |
| **Simi** (Lamina Labs, YC) | Whiteboard explainer generator with API | Prompt or document ([YC launch](https://www.ycombinator.com/launches/REC-simi-the-fastest-ai-whiteboard-explainer-video-generator)) | Hand-drawn whiteboard | 80+ languages ([YC launch](https://www.ycombinator.com/launches/REC-simi-the-fastest-ai-whiteboard-explainer-video-generator)) | $19.99/month for 6,000 credits up to $99.99 ([RuntimeWire](https://runtimewire.com/article/lamina-labs-raises-4-8-million-simi-ai-explainer-video)) (unverified) | SDK is MIT; engine closed ([mer.vin](https://mer.vin/2026/05/simi-by-lamina-labs-whiteboard-explainer-videos-from-prompts-and-documents/)) (unverified) | API, Python/Node SDK, and an MCP server per one report ([RuntimeWire](https://runtimewire.com/article/lamina-labs-raises-4-8-million-simi-ai-explainer-video)) |
| **OpenMontage** | Open source agentic video studio | Plain-language brief | 11 pipelines incl. "Animated Explainer" and "Animation"; images from FLUX, Imagen, GPT Image 2; Remotion, Manim, HyperFrames for rigged SVG characters; stock footage ([README](https://raw.githubusercontent.com/OpenMontageInc/OpenMontage/main/README.md)) | Not stated; Google TTS listed ([README](https://raw.githubusercontent.com/OpenMontageInc/OpenMontage/main/README.md)) | Free; you pay providers | AGPL-3.0; about 45k stars ([DEV](https://dev.to/creeta/openmontage-has-45k-stars-and-no-proprietary-orchestrator-437i)) | Yes. Claude Code, Codex, Cursor and others are the orchestrator ([search summary](https://github.com/calesthio/OpenMontage)) |
| **HyperFrames** (HeyGen) | HTML-to-MP4 framework for agents | HTML compositions | Whatever the HTML draws | n/a | Free core; hosted Pro $25/month ([search summary](https://github.com/heygen-com/hyperframes)) | Apache-2.0 ([GitHub](https://github.com/heygen-com/hyperframes)) | Claude plugin with about 2,100 installs ([claude.com](https://claude.com/plugins/hyperframes)); Codex plugin via `codex plugin marketplace add heygen-com/hyperframes` ([README](https://raw.githubusercontent.com/heygen-com/hyperframes/89edb0af0059fc599ec7b17c1078ab49a46d9da2/README.md)) |
| **Remotion** | React-to-video framework | React code | Whatever the code draws | n/a | Free for individuals and small teams; company license above that ([Remotion compare](https://www.remotion.dev/docs/compare/motion-canvas)) | Source-available | Agent Skills, a skills-over-MCP endpoint, and a Codex plugin ([MCP docs](https://www.remotion.dev/docs/agents/mcp), [Codex plugin](https://www.remotion.dev/docs/ai/codex-plugin)). The MCP does not render ([Tella](https://www.tella.com/blog/how-to-use-remotion-agent-skills-with-claude-code)) |
| **Higgsfield MCP** | Generative video models via MCP | Prompt, images | Seedance, Kling, Veo, Hailuo clips ([Higgsfield blog](https://higgsfield.ai/blog/Generate-AI-Videos-From-Claude-with-Higgsfield-MCP)) | Not stated | Credits; 10 s Seedance 2.5 clip = 70 credits at 720p ([Creatify](https://creatify.ai/id/blog/what-is-higgsfield-mcp-what-it-does-what-it-costs-and-how-to-use-it)) | No | Remote MCP with sign-in, no key; Claude Code via CLI and skills; lists a "video-explainer" skill (unverified) |
| **Pictory MCP** | Article/script to stock-footage video | Text, URL | Stock footage plus captions ([Creatify](https://creatify.ai/blog/pictory-pricing-(2026)-plans-credits-and-what-you-ll-actually-pay)) | Not checked | $29/month list; promo $12.50 ([Pictory](https://pictory.ai/pricing-page)) | No | MCP for Claude, ChatGPT, Cursor, VS Code on all plans ([Pictory](https://pictory.ai/pricing-page)) |
| **OpusClip MCP** | Clips long videos into shorts | Existing long video only | Captioned clips | Not checked | Credit-metered ([Opus](https://www.opus.pro/mcp)) | No | 29 tools, `claude mcp add --transport http opusclip https://mcp.opus.pro/mcp` ([Opus](https://www.opus.pro/mcp)) |
| **LottieFiles MCP** | Prompt-to-Lottie and Motion Copilot | Prompt | Vector motion | n/a | Shared AI credits ([LottieFiles](https://lottiefiles.com/tools/prompt-to-lottie)) | No | MCP for Claude and Cursor ([LottieFiles AI](https://lottiefiles.com/ai)) |
| **Manim agents** (Code2Video, TheoremExplainAgent, manim-generator) | Research code: planner + coder + critic writing Manim | Topic or theorem | 3Blue1Brown-style math diagrams | No | Free | MIT for Code2Video and manim-generator ([DEV](https://dev.to/wonderlab/open-source-project-of-the-day-part-16-code2video-intelligent-framework-for-generating-40ph), [ecosyste.ms](https://awesome.ecosyste.ms/projects/github.com%2Fmakefinks%2Fmanim-generator)) | Python scripts, not plugins |

### 1.2 Product Hunt and YC launches, 2025 to 2026

| Product | Claim | Input | Style | Notes |
|---|---|---|---|---|
| **Lunair** | Explainer and marketing videos with "consistent characters", #1 of the day, 15 Feb 2026, 477 upvotes ([PH](https://www.producthunt.com/products/lunair/launches/lunair)) | Text description | Custom scenes, consistent characters; 2D not stated | No pricing or language info on PH |
| **Canvasvid** | "Produced, not templated." Script, consistent characters, 25+ styles incl. flat 2D, animated with camera moves ([PH](https://www.producthunt.com/products/canvasvid)) | Product description | Illustrated scenes + camera moves | 19 languages; maker admits "some styles work better than others" ([PH](https://www.producthunt.com/products/canvasvid)). Closest in concept to our visual layer. Low traction (3 points) |
| **ClipFlux** | Draws every scene "with the same characters from the first scene to the last", Shorts supported ([search summary](https://www.producthunt.com/products/clipflux)) | Topic | Illustrated, consistent cast | Launch date unverified |
| **SceneMixer** | Extracts characters, generates consistent character art, storyboards, vertical episodes ([search summary](https://www.producthunt.com/posts/1241553)) | Script | Story / drama | Unverified details |
| **Doodle Studio** | AI doodle scenes with layer editing, launched 1 Jan 2026 ([PH](https://www.producthunt.com/products/doodle-studio/launches)) | Prompt | Doodle | |
| **VyraVid, Scribe Animator, Animator** | Hand-drawn whiteboard explainers; Scribe Animator builds editable SVG scenes ([search summary](https://www.producthunt.com/products/animator)) | Prompt | Whiteboard | |
| **ToMotion** | Prompt, doc or slides to animated explainer ([search summary](https://www.producthunt.com/posts/1224884)) | Prompt, doc | Animated explainer | Date unverified |
| **Knowlify** (YC S25) | Launched as "the ElevenLabs for explainer videos" ([YC launch](https://www.ycombinator.com/launches/OAm-knowlify-the-elevenlabs-for-explainer-videos)); its YC page now describes a done-for-you ad agency ([YC](https://ycombinator.com/companies/knowlify)) | | | Looks like a pivot away from self-serve explainers (inferred) |

### 1.3 Big players

| Product | Input | Visual style | Indic | Price | In coding agent |
|---|---|---|---|---|---|
| **InVideo AI v4** | Prompt; "up to 30 mins of video from a single prompt" ([InVideo](https://invideo.io/pricing/?irgwc=1)) | Stock, generative clips, templates incl. animated explainers ([TechRadar](https://techradar.com/reviews/invideo-review)) | Hindi not confirmed in sources found | Sources conflict: about $20 to $1,000/month tiers ([Creatify](https://creatify.ai/blog/invideo-pricing-(2026)-plans-credits-and-what-you-ll-actually-pay)) | No |
| **Pictory** | Script, article, URL | Stock footage scenes ([Creatify](https://creatify.ai/blog/pictory-pricing-(2026)-plans-credits-and-what-you-ll-actually-pay)) | Not checked | From $29/month list ([Pictory](https://pictory.ai/pricing-page)) | MCP (see 1.1) |
| **Synthesia** | Script | AI avatars (out of our scope) | 160+ languages per one source ([Creatify](https://creatify.ai/id/blog/synthesia-pricing-(2026)-plans-credits-and-what-you-ll-actually-pay)) | Free to $89/month, Enterprise custom ([Synthesia](https://synthesia.io/pricing)) | No |
| **Vyond Go** | Text, document, script or URL ([Teachfloor](https://www.teachfloor.com/blog/vyond-pricing)) | Rigged 2D characters in Vyond's house style | Not checked | 800 credits per Vyond Go video; Starter about $99/month ([Teachfloor](https://www.teachfloor.com/blog/vyond-pricing), [Vyond FAQ](https://help.vyond.com/hc/en-us/articles/35670407641364-Pricing-Update-FAQ)) | No |
| **Animaker** | Prompt | Character builder, whiteboard, auto lip-sync ([Software Advice](https://www.softwareadvice.com/video-making/animaker-profile/)) | Not checked | About $15 to $43/month ([Knowlify](https://knowlify.com/articles/animaker-pricing)) | No |
| **Steve AI** (Animaker) | Pasted blog text, not links ([review](https://mspoweruser.com/steve-ai-review)) | Animated characters and stock | Hindi voiceover among 8 languages ([Steve AI](https://steve.ai/alternatives)) | Sources conflict, $15 to $80/month ([G2](https://www.g2.com/products/steve-ai-steve-ai/pricing)) | No |
| **Fliki** | Blog, script | Stock and AI images with voice ([Top50](https://top50aitools.com/pricing/fliki)) | Hindi expressive voices ([Fliki](https://fliki.ai/whats-new/multilingual-voices)); Gujarati listed only on third-party page | From about $8 to $88/month, conflicting ([Capterra](https://www.capterra.com/p/246351/Fliki/pricing/)) | No |
| **Revid** | Topic, URL, auto-mode | Faceless shorts, caption templates ([toolchase](https://toolchase.com/tool/revid/)) | Not checked | About $39 to $199/month, conflicting ([FluxNote](https://fluxnote.io/guides/revid-ai-pricing-2026)) | No |
| **OpusClip** | Long video only | Clips | n/a | Credits | MCP (see 1.1) |
| **Higgsfield** | Prompt, images | Generative video models | Not checked | From $19/month (unverified) | MCP (see 1.1) |
| **Hedra** | Image + audio | Character-3 talking characters; keeps stylized art style per reviews ([Magic Hour](https://magichour.ai/blog/guide-to-hedra-ai)) | n/a | Studio $20 to $100/month; API from 1.13 cents/s, lip-sync 2.5 cents/s ([usagepricing](https://usagepricing.com/blueprint/hedra)) | API only. Talking avatars are out of phase 1 |
| **Google Vids** | Prompt, reference images | Veo 3.1 clips, 720p, 9:16 supported ([Google help](https://support.google.com/docs/answer/16143507?hl=en), [Workspace](https://workspaceupdates.googleblog.com/2026/01/ingredients-to-video-portrait-vids.html)) | Not checked | Free clip generation for any Google account ([Google](https://blog.google/products-and-platforms/products/workspace/google-vids-updates-march-2026)) | No |
| **Canva** | Prompt | 4 s Magic Media clips, 8 s Veo clips ([Canva help](https://www.canva.com/help/using-magic-media/), [Magic Hour](https://magichour.ai/blog/canva-ai-video-explained-features-pricing-and-whether-its-worth-using-in-2026)) | n/a | Pro plan limits | No |
| **Adobe Firefly** | Uploaded footage + prompt | Quick Cut auto-edits footage ([eMarketer](https://www.emarketer.com/content/adobe-ai-powered-firefly-update-makes-genai-standard-feature)) | n/a | Not checked | No |

Captions (Mirage) was not researched in depth. Its focus is talking avatars, which phase 1 excludes.

### 1.4 India-specific

I found no commercial Indian product that makes illustrated explainer shorts from a topic in Hindi or Gujarati. The closest is **SaarthiX**, a hackathon project for mobile-first explainers in Indian languages ([Devpost](https://devpost.com/software/saarthix)). Indian AI video money goes to micro-dramas (Kuku, Pocket FM) and localized ads (Lemonpeel) ([search summary](https://inc42.com/features/the-year-ai-rewrote-indias-microdrama-script/), [YourStory](https://yourstory.com/2026/02/kuku-fm-ai-first-micro-drama-lal-chand-bisu-ai-impact)).

### 1.5 Honest quality read (inferred)

- **Whiteboard tools** (Golpo, Simi, VyraVid, Animator) are the most mature topic-to-explainer products. The format is cheap to make well, because line drawings hide model errors. It reads as educational, not as a news reel.
- **Stock-footage tools** (Pictory, InVideo, Fliki, Revid) are the "glorified slideshow" that even a competitor's launch post calls out ([Canvasvid on PH](https://www.producthunt.com/p/canvasvid/why-most-ai-video-tools-give-you-a-glorified-slideshow)).
- **Illustrated-with-characters tools** (Canvasvid, Lunair, ClipFlux) target our look. They are young, and Canvasvid says quality varies by style.
- **Template 2D tools** (Vyond, Animaker, Steve AI) have consistent rigged characters. Every video shares the vendor's house look.
- **Agent frameworks** (HyperFrames, Remotion, OpenMontage) give full control but ship no illustration source. This is the prototype's failure mode.

### 1.6 Where the gap is, and who is closest

The gap is the intersection of five things no single product covers:
1. Runs in the user's own Claude Code or Codex, so the subscription pays for the LLM work.
2. Multi-perspective research and fact checking before the script.
3. Illustrated 2D scenes with a recurring cast and a per-brand style, not whiteboard and not stock.
4. Hindi and Gujarati narration of good quality.
5. A quality gate that compares against references.

Closest by axis:
- **Agent-native and topic to explainer:** Golpo. Fixed whiteboard look, paid per minute, closed engine.
- **Open source and agent-native:** OpenMontage. Same architecture as ours. AGPL. No visible quality bar.
- **Visual ambition:** Canvasvid and Lunair. Not agent-native. No Indic focus found.

Golpo is the most likely to move into our space, because it already has the MCP, the Codex and Claude Code integrations, and 170,000 users ([YC](https://www.ycombinator.com/companies/golpo)) (inferred).

---

## 2. The 2D visual asset layer

### 2.0 Why the prototype looked flat (inferred)

The prototype had only HTML, CSS, text, icons and charts. With those parts, every frame becomes an infographic. The storyboard picked from one family of blueprints, so frames looked alike. The critic checked defects, not richness (see section 3). The fix is a new source of pictures, not better CSS.

### 2.1 Image models with style and character consistency

| Model | Good for in a 9:16 explainer | Consistency features | Access | Cost per image | License / notes |
|---|---|---|---|---|---|
| **Nano Banana Pro** (Gemini 3 Pro Image) | Hero scenes, text in image, editing with refs | Multi-image input; 560 tokens per input image ([Google Cloud](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/gemini/3-pro-image)) | Gemini API, Vertex, OpenRouter, fal | About $0.134 at 1K/2K, $0.24 at 4K; batch about half ([DEV guide](https://dev.to/akaranjkar08/nano-banana-pro-gemini-3-pro-image-developer-guide-api-2026-104c)) | No free tier ([search summary](https://magichour.ai/blog/nano-banana-pro-pricing)) |
| **Nano Banana 2** (Gemini 3.1 Flash Image) | Bulk scene elements, fast iterations | Multi-image input; 1,120 tokens per input image ([Vertex](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/models/gemini/3-1-flash-image)) | Gemini API, Vertex, fal, OpenRouter | About $0.045 at 0.5K to $0.151 at 4K ([getaiperks](https://www.getaiperks.com/en/ai/nano-banana-2-pricing)) (unverified) | Same key as Gemini TTS |
| **GPT Image 2** | Clean flat illustration, strong text rendering | Image edits with references | OpenAI API, fal; **built into Codex CLI on a ChatGPT plan, no key** ([OpenAI forum](https://community.openai.com/t/introducing-gpt-image-2-available-today-in-the-api-and-codex/1379479), [Codex pricing](https://developers.openai.com/codex/pricing.md)) | About $0.01 low, $0.06 medium, $0.22 high at 1024 ([Segmind](https://www.segmind.com/models/gpt-image-2/pricing)) | Transparent background not supported per official reference; preview reported then withdrawn ([OpenAI forum](https://community.openai.com/t/is-transparent-background-support-broken-in-gpt-image-2/1402707/5)) |
| **Seedream 4.5** | Cheap high-res scenes | Up to 10 reference images ([melies](https://melies.co/compare/flux-2-pro-vs-seedream-4-5)) | fal, Replicate | $0.04 up to 4 MP on fal ([fal](https://fal.ai/models/fal-ai/bytedance/seedream/v4.5/text-to-image)) | Closed weights |
| **FLUX.2 [pro] / [dev]** | Style LoRA for a fixed house style | Up to 9 references on edit; LoRA training on fal ([search summary](https://fal.ai/flux-2)) | BFL API, fal, Replicate | Megapixel-based; FLUX.2 dev Turbo about $0.008 ([search summary](https://fal.ai/flux-2)) | Check dev weights license before commercial use |
| **Qwen-Image-Edit-2511** | Open-weight character-consistent edits | Better single and multi-person consistency ([Alibaba Cloud](https://www.alibabacloud.com/blog/qwen-image-edit-2511-improve-consistency_602762)) | Hugging Face, fal, Replicate | About $0.037 per 1 MP on fal ([pricepertoken](https://pricepertoken.com/image/model/qwen-qwen-image-edit-2511)) | Apache-2.0 ([Vast](https://vast.ai/model/qwen-image-edit)) |
| **Recraft V4 Styles** | Locked brand illustration style from 1 to 10 reference images, no training ([Recraft docs](https://www.recraft.ai/docs/api-reference/models/recraft-v4-styles)) | `style_id` reused across calls; `style_match` precise or flexible | Recraft API, fal, Replicate | $0.035 raster, $0.05 vector; style creation $0.005 ([Recraft pricing](https://www.recraft.ai/docs/api-reference/pricing.md)) | Recraft claims 91.6% win rate in precise mode; vendor claim (unverified) |
| **Local FLUX via mflux** | Free fallback on Apple Silicon | None | Local | $0 | Already wired in the HyperFrames `media-use` skill (`~/.claude/skills/media-use/references/operations.md`) |

Takeaways:
- For **style lock**, Recraft V4 Styles is the only API built for it. It returns SVG too.
- For **character lock**, use a reference-capable model (Nano Banana Pro, Seedream 4.5, FLUX.2, Qwen-Image-Edit) fed with a fixed character sheet. No vendor publishes a consistency benchmark (unverified).
- For **Codex users**, GPT Image 2 costs nothing extra. It draws on plan limits at about 3 to 5 times the rate of text work ([search summary](https://developers.openai.com/codex/pricing.md)). The HyperFrames `media-use` skill already uses this path (`~/.claude/skills/media-use/scripts/lib/codex-provider.mjs`).
- Claude Code has no built-in image tool. Claude Code users need a key (inferred).

### 2.2 Vector and SVG generation

| Option | Good for | Quality | Cost | License | From code |
|---|---|---|---|---|---|
| **Recraft V4 Vector / Styles Vector** | Animatable flat illustrations, icons, spot art | Best available vector model (inferred) | $0.05 to $0.30 per image ([Recraft](https://www.recraft.ai/docs/api-reference/pricing.md)) | Commercial API | Yes |
| **Recraft vectorize** | Turn raster scene art into SVG layers | Good for flat styles (inferred) | $0.01, Pro $0.04 ([Recraft](https://www.recraft.ai/docs/api-reference/pricing.md)) | API | Yes |
| **VTracer** | Local raster-to-SVG | Fine for flat color art, poor for gradients (inferred) | $0 | MIT ([ecosyste.ms](https://awesome.ecosyste.ms/projects/github.com%2Fvisioncortex%2Fvtracer)) | CLI, Python, Node |
| **LLM-written SVG** (Claude, GPT, Gemini) | Diagrams, simple shapes, icons, arrows, UI-like parts | Good for geometry, weak for figures and scenes. Design Arena SVG board top three: GPT-5.6 Sol 1366, Claude Fable 5 1353, Gemini 3.1 Pro 1334 ([modelgrep](https://modelgrep.com/best/svg)) (unverified) | Subscription tokens | n/a | Native |
| **StarVector** | Image or text to SVG code | Research grade | Self-host | Apache-2.0 per mirror ([SourceForge](https://sourceforge.net/mirror/starvector/)) (unverified) | Python |
| **OmniSVG** | Text or image to complex SVG | Research grade | Self-host | Weights Apache-2.0; training data CC BY-NC-SA ([HF](https://huggingface.co/OmniSVG/OmniSVG1.1_4B)) | Python |

Benchmarks: SVGenius tests understanding, editing and generation, but covers mid-2025 models only ([arXiv 2506.03139](https://arxiv.org/pdf/2506.03139)).

### 2.3 Lottie and Rive

| Option | Good for | Cost | License | From code |
|---|---|---|---|---|
| **LottieFiles free library** | Small accents: checkmarks, arrows, loaders, emoji reactions | Free | Lottie Simple License allows commercial use ([LottieFiles help](https://help.lottiefiles.com/hc/en-us/articles/900002438343-Can-I-use-a-free-animation-on-Lottiefiles-for-commercial-business-use)); some files carry creator licenses, so check each ([LottieFiles docs](https://docs.lottiefiles.com/en/integrations/after-effects/02_explore/premium-animations)) | Yes |
| **Prompt-to-Lottie / Motion Copilot 2.0** | Generating simple vector loops | Shared AI credits ([LottieFiles](https://lottiefiles.com/tools/prompt-to-lottie)) | Commercial | MCP and WebMCP ([LottieFiles blog](https://lottiefiles.com/blog/working-with-lottie-animations/how-to-create-animations-with-ai-using-lottie-creator-webmcp)) |
| **OmniLottie** | Research text-to-Lottie | Self-host | See repo ([arXiv 2603.02138](https://arxiv.org/pdf/2603.02138)) | Python |
| **HyperFrames Lottie adapter** | Plays lottie-web and dotLottie in a seek-safe timeline | $0 | Apache-2.0 | Built in ([adapter source](https://github.com/heygen-com/hyperframes/blob/main/packages/core/src/runtime/adapters/lottie.ts), local `~/.claude/skills/remotion-to-hyperframes/references/lottie.md`) |
| **Rive CLI + Rive Markup Language** | Agent-authored `.riv` files with state machines; renders frames headless; works in CI ([Rive](https://rive.app/agents)) | Free to build; sign-in to export | Runtimes described as open source ([Rive](https://rive.app/agents)) | Yes, plain text |
| **rive-mcp** (community) | Renders `.riv` animations and state machines to WebM in headless Chromium ([README](https://raw.githubusercontent.com/odu33104/rive-mcp/HEAD/README.md)) | Free | See repo | MCP |

Lottie is the easiest motion format to drop into HyperFrames today. Rive's text format is new and promising for rigged characters, but video export is through community tools only (inferred).

### 2.4 Rigged 2D characters

| Approach | Good for | Quality | Cost | License | From code |
|---|---|---|---|---|---|
| **SVG cutout rig** (separate head, torso, arms, mouths, eyes as layers, animated by GSAP in HyperFrames) | Blink, talk, point, nod, walk-in; recurring host or "common man" figure | High if the art is good; motion is limited to cutout style (inferred) | $0 runtime | Ours | Full |
| **Rhubarb Lip Sync** | Mouth shapes from audio; WASM port exists ([jsDelivr](https://www.jsdelivr.com/package/npm/rhubarb-lip-sync)) | Default recognizer is English only; pass the transcript for better results ([GitHub](https://github.com/wzpan/rhubarb-lip-sync)) | $0 | See repo | CLI, JSON output |
| **Iki** | Open web rig engine in TypeScript | Experimental, 2 stars ([ecosyste.ms](https://awesome.ecosyste.ms/projects/github.com%2Fzeikar%2Fiki)) | $0 | Open | Yes |
| **Rive state machines** | Rich character rigs with inputs | High | Editor plans | Runtimes open | Via CLI/RML |
| **Spine** | Pro skeletal animation | High | Editor license needed to ship runtimes, even on the web ([Esoteric forum](https://ar.esotericsoftware.com/forum/d/28670-discussion-on-using-the-spine-runtime-for-commercial-purposes)) | Commercial | Yes, but licensing is a blocker |
| **Vyond / Animaker rigs** | Off-the-shelf characters | Consistent, generic | Subscription | Closed | No API found |

For phase 1, a home-made SVG cutout rig is the right level. Generate the character once as a turnaround and expression sheet, split it into parts (by hand once, or by vectorizing and grouping), and store it in the brand kit. Use mouth swaps only for a "talking" pose. No avatar realism is needed (inferred).

### 2.5 Illustration and icon libraries with usable licenses

| Library | License | Use |
|---|---|---|
| **Open Peeps** | CC0 ([Open Peeps](https://openpeeps.com)) | Mix-and-match hand-drawn people; good base for a cutout rig |
| **unDraw** | Free commercial use; no packs, no competing service, no AI training ([unDraw](https://undraw.co/license), [search summary](https://allsvgicons.com/blog/free-cc0-illustrations-commercial-use/)) | Spot illustrations; recolorable |
| **Humaaans** | Conflicting reports, CC0 or CC BY-NC ([search summary](https://muz.li/blog/best-free-illustration-libraries-for-designers-2026/)) | Verify before use |
| **Storyset** (Freepik) | Free with visible "Designed by Freepik" credit ([Freepik](https://fr.freepik.com/ai/docs/licenses-attribution)) | Avoid; credit line on a reel is awkward |
| **OpenMoji** | CC BY-SA 4.0 ([OpenMoji FAQ](https://openmoji.org/faq)) | Emoji; attribution and share-alike |
| **Fluent Emoji** | MIT per Emojipedia ([Emojipedia](https://shop.emojipedia.org/pages/licenses)) | Emoji; 3D set is out of style for flat 2D |
| **Lucide, Phosphor, Tabler icons** | ISC / MIT ([Lucide](https://github.com/lucide-icons/lucide), [Phosphor](https://github.com/phosphor-icons/core), [Tabler](https://github.com/tabler/tabler-icons)) | Labels and UI chips only. Icons are what made the prototype look generic |
| **HeyGen asset search via HyperFrames media-use** | "75k+ vectors" through the HeyGen CLI ([local skill](file:///Users/divy/.claude/skills/media-use/SKILL.md)) | Check terms before commercial reuse (unverified) |

### 2.6 Image-to-video for subtle 2D motion

| Model | Price on fal | Good for | Risk |
|---|---|---|---|
| **Kling 3.0 Pro** | $0.112/s, $0.168/s with audio ([fal](https://fal.ai/learn/tools/ai-image-to-video-generators)) | Hero shot: camera push, crowd motion, flags, water | Style drift and morphing on flat art (inferred) |
| **Seedance 2.0 Fast / Standard** | $0.24 / $0.30 per s at 720p ([fal](https://fal.ai/learn/tools/ai-image-to-video-generators)) | Same | Same |
| **Veo 3.1** | $0.20/s, Fast from $0.10/s (unverified) ([fal](https://fal.ai/models/fal-ai/veo3.1/fast)) | Same | Same |
| **Wan 2.5 / Wan 2.2** | Wan 2.5 $0.05/s at 480p ([fal](https://fal.ai/pricing)); Wan 2.2 Apache-2.0, self-hostable ([GitHub](https://github.com/Wan-Video/Wan2.2)) | Cheap ambient loops; LoRA for a style | Lower fidelity (inferred) |

A 5 s hero shot costs about $0.55 to $1.50 (inferred from the rates above). Use one or two per reel at most. Instagram exempts clearly stylized content from its December 2026 AI disclosure rule ([TechCrunch](https://techcrunch.com/2026/12/02/instagram-cracks-down-on-undisclosed-realistic-ai-generated-content/)), so a flat illustrated look also avoids reach penalties.

### 2.7 Diagrams and procedural animation

| Tool | Good for | License | Notes |
|---|---|---|---|
| **HyperFrames + GSAP** (current) | Kinetic type, layout motion, SVG draw-on, morphs, parallax | Apache-2.0 | Keep as the compositor |
| **Manim CE** | Math and process diagrams | MIT ([GitHub](https://github.com/ManimCommunity/manim)) | Render separately, place as video layer. Code2Video and TheoremExplainAgent show the pattern ([arXiv 2510.01174](https://arxiv.org/pdf/2510.01174)) |
| **Motion Canvas** | Code-driven diagrams with voiceover sync | MIT ([pkgpulse](https://www.pkgpulse.com/guides/remotion-vs-motion-canvas-vs-revideo-programmatic-video-2026)) | Slower release pace in late 2026 ([Capital & Compute](https://capitalandcompute.net/blog/best-open-source-ai-video-tools/)) |
| **Revideo** | Motion Canvas fork for rendering | MIT; roadmap follows the commercial Midrender product ([pkgpulse](https://www.pkgpulse.com/guides/remotion-vs-motion-canvas-vs-revideo-programmatic-video-2026)) | Not needed if HyperFrames stays |
| **Remotion** | React alternative | Company license | Keep as the fallback named in the prior study |

### 2.8 Maps and data visualization

| Tool | Use | License |
|---|---|---|
| **Natural Earth** | World and country base shapes | Public domain ([Natural Earth terms](https://public.data.npolar.no/quantarctica/Quantarctica/Basemap/World/1st_ReadMe_NE_50m_Countries_Terms%20of%20Use%20Natural%20Earth.htm)) |
| **DataMeet India maps** | India, state, constituency and village boundaries | CC BY 4.0 with credit ([README](https://raw.githubusercontent.com/datameet/maps/master/README.md)) |
| **Survey of India boundaries** | The legally expected India outline incl. disputed areas | Terms not verified ([DataMeet thread](https://groups.google.com/g/datameet/c/1o1Avz434Ck/m/Zx6M9-lEAwAJ)). Use the official outline for any India map. A wrong border on a political topic is a serious risk (inferred) |
| **d3-geo + SVG** | Animated choropleths and highlights in HyperFrames | D3 is ISC ([GitHub](https://www.github.com/d3/d3)) |
| **MapLibre GL JS** | Tiled maps, camera fly-to | BSD-3 ([GitHub](https://github.com/maplibre/maplibre-gl-js)) |
| **Vega-Lite** | Declarative charts an LLM writes reliably | BSD-3 ([Wikipedia](https://en.wikipedia.org/wiki/Vega_and_Vega-Lite_visualisation_grammars)) |
| **Apache ECharts** | Rich animated charts | Apache-2.0 ([GitHub](https://github.com/apache/echarts)) |

Style data visuals with the same palette, line weight and paper texture as the illustrations, so they look drawn and not dashboard-like (inferred).

### 2.9 Recommended visual asset approach

**Principle:** illustrate first, then animate. A frame starts from a picture, not from a text block.

1. **Style bible per brand or series.** Pick one illustration style. Create it once from 3 to 6 reference images. Store a Recraft `style_id` and the reference images in the brand kit. Every generation call passes the style.
2. **Cast sheet.** Design 2 to 4 recurring figures once (for example "the citizen", "the official", "the narrator's hand"). Make a turnaround, 6 expressions and 8 poses each. Split one neutral pose into rig parts as SVG. Store all of it in the kit.
3. **Scene plates.** For each beat, generate a background plate and 1 to 3 foreground elements as **separate images**. Pass the style and cast references. Remove backgrounds with BiRefNet (MIT, [HF](https://huggingface.co/ZhengPeng7/BiRefNet/discussions/4)) or Recraft ($0.01). HyperFrames also has a `remove-background` command (local `~/.claude/skills/embedded-captions/SKILL.md`).
4. **2.5D motion in HyperFrames.** Put plates on depth layers. Animate camera push, parallax, element entrances, SVG draw-on, the character rig (blink, point, talk), and Lottie accents.
5. **Exact content in code.** Numbers, maps, timelines and process diagrams come from D3, Vega-Lite or SVG code, styled to match the illustrations.
6. **Hero motion, rarely.** At most one or two shots per reel go through Kling 3.0 or Seedance 2.0 from an approved plate.
7. **A scene grammar in the storyboard.** Every beat picks one archetype: illustrated scene, character reaction, map, data, diagram, kinetic type, or quote card. Rules: at least 60% of beats show an illustration; no more than two type-only beats; no archetype twice in a row.

**Estimated cost per 45 to 60 s reel (inferred):** about 8 beats with 3 images each is about 24 images. At $0.04 to $0.13 each, that is $1 to $3. Two optional 5 s hero shots add $1 to $3. Codex users can cover the images from their plan.

---

## 3. Quality evaluation

### 3.1 What exists

| Method or benchmark | What it measures | Fit for us |
|---|---|---|
| **VBench-2.0** | Faithfulness of generated video: human fidelity, controllability, creativity, physics, commonsense ([arXiv](https://arxiv.org/html/2503.21755v2)) | Low. It targets text-to-video models, not designed explainers |
| **VideoScore2** | VLM scores visual quality, text alignment, physical consistency, with reasoning ([arXiv](https://arxiv.org/abs/2509.22799)) | Low to medium. Useful only for hero i2v shots |
| **Q-Save** | Qwen3-VL-8B video evaluator; warns that sampling 2 frames per second is too sparse ([arXiv](https://arxiv.org/html/2511.18825v2)) | Medium. Supports judging real video, not contact sheets |
| **TheoremExplainBench** | Five metrics incl. visual relevance, element layout, visual consistency ([arXiv](https://arxiv.org/html/2502.19400v2)) | High. Closest published rubric for explainer videos |
| **Code2Video** | VLM critic for layout; VLM-as-judge for aesthetics; **TeachQuiz** tests whether a VLM learns the concept from the video ([arXiv](https://arxiv.org/html/2510.01174v1)) | High. TeachQuiz idea maps to "does the viewer get the point" |
| **AesEval-Bench** (ICLR 2026) | Design aesthetics across typography, layout, color, graphics ([arXiv](https://arxiv.org/html/2603.01083)) | High for frame-level design |
| **Graphic-Design-Bench** | Pairwise MLLM judge ("M-Judge") vs ground truth on aesthetics, clarity, creativity, consistency ([arXiv](https://arxiv.org/pdf/2604.04192)) | High. Pairwise against references |
| **Adobe DRS / DRS-Bench** | Specialist agents per aspect (color harmony, alignment) ([arXiv](https://arxiv.org/html/2508.10745v2)) | High. Specialist critics, not one generalist |
| **GPT vs design principles** | GPT scores beat heuristics vs 60 human raters, only under certain conditions ([arXiv](https://arxiv.org/html/2410.08885)) | Caution |
| **Design Arena, Arena.ai** | Human pairwise votes, Bradley-Terry Elo ([aiwiki](https://aiwiki.ai/wiki/designarena), [Arena](https://arena.ai/es/leaderboard/text-to-video)) | Method to copy for our own small arena |

### 3.2 Known failure modes of LLM and VLM judges

| Failure | Evidence |
|---|---|
| **Position bias** in pairwise judging, larger when quality gaps are small | [arXiv 2406.07791](https://arxiv.org/abs/2406.07791v6) |
| **Self-preference**: judges favor their own model's outputs | [arXiv 2504.03846](https://arxiv.org/pdf/2504.03846), [survey 2411.15594](https://arxiv.org/pdf/2411.15594) |
| **Visual manipulation**: polished surface features inflate VLM judge scores; prompt fixes do not remove it | [EMNLP 2025, arXiv 2505.15249](https://arxiv.org/html/2505.15249v2) |
| **Judging without looking**: VLM judges pay limited attention to the image | [ACL 2026, arXiv 2604.17768](https://arxiv.org/abs/2604.17768) |
| **Right verdict, wrong reason** on artifacts | SALART-VQA preprint, [arXiv 2606.12671](https://arxiv.org/pdf/2606.12671) (unverified link match) |
| **Pairwise flips on distractors** 35% vs 9% for absolute scores | [arXiv 2504.14716](https://arxiv.org/pdf/2504.14716) |
| **Scale choice**: 0 to 5 gives the best human agreement; 0 to 10 is worst | [arXiv 2601.03444](https://arxiv.org/pdf/2601.03444) |
| **Score vs pairwise conflicts** from coarse integer scales | [TrustJudge, arXiv 2509.21117](https://arxiv.org/pdf/2509.21117) |

### 3.3 Why the prototype critic said "ship"

From `instagram-post-creator/studio/agents/critic.md`:
- All 22 checks look for **defects** (overflow, safe zone, legibility). None asks whether a frame is illustrated, inventive or as good as a reference. A competent but boring reel passes.
- The rule "ship when there are no blockers and at most 2 majors" makes ship the default.
- It judges a **contact sheet of stills**, so it cannot see motion or pacing.
- It runs on the same model family that built the reel, so self-preference applies.
- It compares only to the reel's own plan and kit, never to an outside bar.

### 3.4 Recommended evaluation approach

Three layers. A reel ships only when all three pass.

**Layer 1. Deterministic checks (no LLM).**
- ffprobe format, duration, loudness. OCR text inside safe zones (keep from prototype).
- **Fill ratio** per sampled frame: share of non-background pixels. Fail below a tuned threshold.
- **Illustration share**: share of beats whose frame contains a generated image or illustration layer, read from the storyboard and DOM. Fail below 60%.
- **Variety**: perceptual-hash or image-embedding distance between adjacent beats. Fail when two adjacent beats are too similar.
- **Motion energy**: mean frame difference per second. Fail when any 3 s window is near zero outside a declared hold.

**Layer 2. Pairwise judging against references.**
- Build a **reference set** of 10 to 20 reels the owner considers the bar (competitor or creator reels, used only for internal evaluation). Add our own best reels over time.
- Judge input: short clips or dense frame strips per beat (at least 4 fps around transitions), plus audio transcript. Gemini accepts video directly (inferred from Gemini's video input support; check the current API).
- Ask "which is better on X" for each dimension, against 3 random references. Dimensions: illustration richness, concept and visual metaphor, composition and fill, variety, motion craft, character presence, typography, and voiceover match. Use a 0 to 5 anchored scale per dimension for diagnostics only.
- Run each pair **twice with positions swapped**. Count a win only when both orders agree.
- Use a **judge from a different vendor** than the builder (Gemini or GPT for Claude-built reels). This matches the cross-judge rule already in the owner's model config.
- **Ship rule:** the reel must beat or tie the median reference on at least 6 of 8 dimensions, and on illustration richness without exception. Default to "fix". The judge must cite a frame and time as evidence for every win.
- Add a **TeachQuiz-style check**: a fresh model watches the reel without the script and answers 3 questions about the topic. Fail if it misses the key point.

**Layer 3. Human calibration.**
- The owner rates the first 30 reels pairwise against references.
- Measure judge-human agreement per dimension. Drop or rewrite dimensions under about 70% agreement (threshold inferred).
- Re-run this calibration when models change.

Cost per reel: about 8 dimensions x 3 references x 2 orders = 48 judge calls on short clips (inferred). Batch them into one call per reference pair with all dimensions to keep it near 6 calls.

---

## 4. Setup and API keys

### 4.1 How existing tools onboard users

| Mechanism | How it works | Example |
|---|---|---|
| **Claude Code plugin `userConfig`** | Manifest declares fields. Claude Code prompts when the plugin is enabled. `sensitive: true` masks input and stores the value in the OS keychain, not `settings.json`. Values reach MCP server `env` as `${user_config.KEY}` and hooks as `CLAUDE_PLUGIN_OPTION_<KEY>`. Non-sensitive values also show in `/config` ([manifest reference](https://code.claude.com/docs/en/plugins-reference)) | Telegram channel example in the docs |
| **`${CLAUDE_PLUGIN_DATA}`** | Persistent per-plugin folder for caches and installed deps, kept across updates ([manifest reference](https://code.claude.com/docs/en/plugins-reference)) | Store the brand kit cache, models, fonts |
| **MCPB bundles** (Claude Desktop) | `user_config` in `manifest.json`; Desktop builds a settings form; sensitive values go to the OS secret store; injected via `${user_config.api_key}` ([Anthropic engineering](https://www.anthropic.com/engineering/desktop-extensions)) | One-click install |
| **Codex MCP config** | `~/.codex/config.toml` or project `.codex/config.toml`; `env_vars` forwards named variables from the user's environment; `env` sets literals ([Codex MCP docs](https://developers.openai.com/codex/mcp)) | Most local MCP servers |
| **Codex plugins** | Manifest at `.codex-plugin/plugin.json`; installed with `codex plugin marketplace add owner/repo`; **secrets must not be in the package**; remote MCP auth is OAuth or a declared API-key header entered at connection time ([Codex plugin build](https://developers.openai.com/codex/plugins/build/)) | HyperFrames, Remotion |
| **Remote MCP with OAuth** | No key to paste; user signs in | Higgsfield ([blog](https://higgsfield.ai/blog/Generate-AI-Videos-From-Claude-with-Higgsfield-MCP)), Golpo remote server, ElevenLabs hosted MCP (unverified) ([mcpservers](https://mcpservers.org/servers/elevenlabs/elevenlabs-mcp)) |
| **Env var in `claude mcp add`** | `claude mcp add ... -e KEY=...` then `uvx <server>` | Golpo `GOLPO_API_KEY` ([Golpo guide](https://video.golpoai.com/guide/golpo-ai-mcp-server)), ElevenLabs `ELEVENLABS_API_KEY` ([GitHub](https://github.com/elevenlabs/elevenlabs-mcp)) |
| **`.env` file** | Copy `.env.example` to `.env` | OpenMontage ([README](https://raw.githubusercontent.com/OpenMontageInc/OpenMontage/main/README.md)) |
| **Delegated CLI auth** | Tool shells out to a CLI the user already signed in to | HyperFrames `media-use` uses the `heygen` CLI and the Codex CLI for images (local `~/.claude/skills/media-use/SKILL.md`) |
| **MCP elicitation, URL mode** | Server sends the user to a URL to enter a secret out of band. The 2026-07-28 spec says servers MUST NOT ask for API keys with form mode ([MCP spec](https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation)) | Future-proof path for key entry |

Known problems: a May 2026 report says `sensitive` values did not persist to the keychain on macOS ([claudeissues](https://claudeissues.com/issue/62442-bug-plugin-sensitive-userconfig-not-persisted-to-keychain-credentials-json-setti)), and `userConfig` does not reach Claude Code on the web ([claudeissues](https://claudeissues.com/issue/79124-claude-code-on-the-web-no-way-to-supply-plugin-userconfig-secrets-to-cloud-sessi)). Both are third-party reports (unverified).

### 4.2 Recommended setup

1. **One required key, the rest optional.** A Google AI Studio key covers Nano Banana images, Gemini TTS and the cross-vendor judge (inferred from the model list above). Sarvam is optional and unlocks better Hindi and Gujarati. fal, Recraft and ElevenLabs are optional upgrades.
2. **Claude Code:** declare each key in `userConfig` with `sensitive: true`. Pass them to the MCP server `env` with `${user_config.KEY}`.
3. **Codex:** ship a `/setup` skill that writes keys to the macOS keychain (`security add-generic-password`) or to `~/.config/<app>/keys.env` with mode 600. The MCP server reads env first, then the keychain, then the file. Never put keys in the plugin folder.
4. **Codex image path:** detect the Codex CLI and use its built-in GPT Image 2 tool, so Codex users need no image key.
5. **A `doctor` command** that makes one cheap call per configured provider and prints which features are on. Degrade gracefully: no image key means local mflux FLUX or library assets, with a warning that quality drops.
6. Later, add URL-mode elicitation so a missing key opens a local page to paste it.

---

## 5. TTS for English, Hindi and Gujarati

| Engine | English | Hindi | Gujarati | Word timestamps | Cost | Notes |
|---|---|---|---|---|---|---|
| **Sarvam Bulbul v3** | Indian English | Yes | Yes (11 Indian languages) ([Sarvam](https://www.sarvam.ai/text-to-speech)) | Not documented for TTS. Sarvam STT (Saaras v4) gives word timestamps since 26 Nov 2026 ([Sarvam docs](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/how-to/word-level-timestamps)) | ₹30 per 10K chars ([Sarvam docs](https://docs.sarvam.ai/api/getting-started/pricing)) | Best Indic fit (inferred). About ₹3 for a 60 s Hindi script (inferred) |
| **Sarvam Bulbul v4 Flash** | Indian English | Yes | Not verified | Not documented | ₹20 per 10K chars ([Sarvam](https://www.sarvam.ai/text-to-speech)) | Newer and cheaper; test Gujarati |
| **Gemini TTS** (2.5 Pro / 3.1 Flash preview) | Yes | GA | **Preview** ([Google Cloud](https://docs.cloud.google.com/text-to-speech/docs/gemini-tts)) | Not found ([search summary](https://docs.cloud.google.com/text-to-speech/docs/gemini-tts)) | $1/M text tokens in, $20/M audio tokens out ([InVideo blog](https://invideo.io/blog/ai-voice-model-pricing/)) (unverified) | Style prompts; same key as images |
| **Google Chirp 3 HD** | Yes | Yes | Yes, `gu-IN` ([Google Cloud](https://docs.cloud.google.com/text-to-speech/docs/chirp3-hd?hl=ko)) | SSML `<mark>` timepoints exist, but Chirp 3 HD SSML support does not list `mark` ([release notes](https://docs.cloud.google.com/text-to-speech/docs/release-notes)) | Price not confirmed; see [pricing](https://cloud.google.com/text-to-speech/pricing) | Needs a Google Cloud project, not just an AI Studio key (inferred) |
| **ElevenLabs Eleven v3 / v4** | Yes | Yes | Yes (`gu`) ([ElevenLabs models](https://elevenlabs.io/docs/overview/models)) | `with-timestamps` returns character timing; default model is Multilingual v2, v3 support unclear ([API ref](https://elevenlabs.io/docs/it/api-reference/text-to-speech/convert-with-timestamps.md)). Separate forced alignment API ([docs](https://elevenlabs.io/docs/capabilities/forced-alignment)) | About $0.10 per 1K chars for v3 ([InVideo blog](https://invideo.io/blog/ai-voice-model-pricing/)); v4 cut prices 20% in Oct 2026 ([usagepricing](https://www.usagepricing.com/blueprint/activity/elevenlabs-2026-09-28-v3-conversational-dubbing-v2)) (unverified) | Best English expressiveness and cloning (inferred). Multilingual v2 and Flash lack Gujarati |
| **IndicF5** (AI4Bharat) | No | Yes | Yes | No | $0, self-host | MIT ([HF](https://huggingface.co/ai4bharat/IndicF5)) |
| **Indic Parler-TTS** | Yes | Yes | Yes (21 languages) ([HF](https://huggingface.co/ai4bharat/indic-parler-tts)) | No | $0, self-host | Apache-2.0 per one paper ([arXiv](https://arxiv.org/html/2604.25441)). Open models still trail commercial ones ([same paper](https://arxiv.org/html/2604.25441)) |

**Word timestamps:** do not rely on the TTS engine. Run forced alignment on the final audio with the known script. Options: WhisperX (already used by the HyperFrames `embedded-captions` skill, local `~/.claude/skills/embedded-captions/SKILL.md`), Sarvam Saaras v4 word timestamps for Hindi and Gujarati, or ElevenLabs forced alignment. Test Gujarati alignment early. It is the least proven path (inferred).

**Recommendation:** English: Gemini TTS by default (one key), ElevenLabs v3 as the premium option. Hindi and Gujarati: Sarvam Bulbul v3 by default, Gemini TTS as fallback, ElevenLabs v3 as premium.

---

## Recommended phase-1 stack and open questions

### Stack

| Layer | Choice | Why |
|---|---|---|
| Host | Claude Code plugin + Codex plugin, same skills, one local MCP server | Matches both ecosystems ([Claude docs](https://code.claude.com/docs/en/plugins-reference), [Codex docs](https://developers.openai.com/codex/plugins/build/)) |
| Research and script | The host model (user's subscription) with web search; multi-perspective research step | No extra cost |
| Style lock | Recraft V4 Styles `style_id` per brand, plus stored reference images | Only API built for style lock |
| Scene and character images | Nano Banana 2 default, Nano Banana Pro for hero frames; GPT Image 2 through Codex when available; Seedream 4.5 or FLUX.2 on fal as alternates | Reference input, low cost, one Google key |
| Vector parts | Recraft V4 Vector and vectorize; VTracer locally | Animatable SVG for rigs and draw-ons |
| Cutouts | BiRefNet or HyperFrames `remove-background` | Free, MIT |
| Characters | Cast sheet + SVG cutout rig in the brand kit; Rhubarb mouths only when needed | Consistency without avatars |
| Motion and render | HyperFrames + GSAP, Lottie adapter for accents | Already working; Apache-2.0 |
| Data, maps, diagrams | D3 / Vega-Lite / SVG; DataMeet and Survey of India outlines; Manim only for math | Exactness |
| Hero motion | Kling 3.0 or Seedance 2.0 via fal, max 2 shots | Cost and drift control |
| TTS | Sarvam Bulbul v3 (hi, gu), Gemini TTS (en), ElevenLabs v3 premium | Quality per language |
| Timing | Forced alignment (WhisperX or Sarvam STT) | TTS timestamps are unreliable |
| Quality gate | Deterministic checks + cross-vendor pairwise judge vs reference reels + owner calibration | Fixes the lenient critic |
| Setup | `userConfig` sensitive keys, Codex `/setup` + keychain, `doctor` command | Simple, secure |

### Open questions

1. **Does reference-based character consistency hold across 8 to 10 scenes?** No vendor publishes this. Run a bake-off: same cast sheet, 10 scenes, across Nano Banana Pro, Nano Banana 2, Seedream 4.5, FLUX.2 and Qwen-Image-Edit. Score with the owner.
2. **Raster plates or SVG?** Raster looks richer. SVG animates better. Test one reel each way.
3. **Which reference reels set the bar?** The owner must pick 10 to 20 before the judge can work.
4. **Gujarati quality.** Gemini TTS Gujarati is preview. Sarvam v4 Flash Gujarati is unverified. Run a blind listening test with native speakers.
5. **India map compliance.** Confirm the Survey of India outline and its license before any map of India ships.
6. **Golpo's direction.** Watch whether Golpo adds illustrated or vertical styles. It has the distribution to close the gap fast.
7. **OpenMontage reuse.** It is AGPL. Read its pipelines for ideas only. Do not copy code into a product we may sell.
8. **Claude Code users and images.** Claude Code has no built-in image tool. Decide whether the minimum setup requires one image key or falls back to local FLUX.
9. **Judge cost and latency.** Measure the real cost of the pairwise judge per reel and cap the fix loop at 2 rounds.
