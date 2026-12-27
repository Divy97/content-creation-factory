# Brand Vault: plan

Status: draft for discussion, 2026-12-21. Worked example: Rajawadu (rajawadu.com, @rajawaduofficial).

## 1. What it is

A Brand Vault is one folder per brand that holds what the factory knows about that brand. Every run for the brand reads it. Today each `/factory:make` starts from nothing. With a vault, the creative brain starts from "this is Rajawadu: a supari-free mukhwas brand in terracotta and cream, warm and short in voice, selling 14 products in clear jars with yellow labels".

The vault has three jobs:

1. **Know the brand.** Story, voice, audience, products, prices and proof, each with a source.
2. **Hold the real assets.** Logo, packshots, label scans and lifestyle photos, indexed so a scene can ask for "Gujarati Royal jar, front, cut out".
3. **Set the guard rails.** What must never change (the jar label, the logo, prices) and what must never be said (health claims).

The vault is built once and corrected by the owner. After that it is reused and kept up to date.

## 2. How a brand gets in (intake)

```
/factory:brand new https://rajawadu.com --instagram rajawaduofficial --assets <drive folder or local folder>
```

The command runs five steps. The owner sees one review page at the end.

| Step | Source | How | Rajawadu result |
| --- | --- | --- | --- |
| 1. Website | URL | Try the structured routes first: WooCommerce `/wp-json/wc/store/v1/products`, Shopify `/products.json`, sitemap. Then read the About/Story/FAQ pages. Pull CSS custom properties and `@font-face` for colours and fonts. | **Worked.** All 14 products with prices, 3 pack sizes and 4 images each, read from the Store API. Palette and font read from theme CSS. |
| 2. Instagram | Handle | Logged out we get only the bio, counts and post dates. To get captions, images and engagement we need one of: (a) Graph API for a business account (OAuth); (b) an export the owner uploads; (c) the owner pastes 10 to 20 post links and we read each one. | **Partial.** Bio, 3,075 followers, 13 recent posts (Sep to Nov 2026: 1 reel, 3 carousels, the rest images). Captions are not readable logged out. |
| 3. Assets | Drive or local folder | Copy, convert HEIC/RAW to PNG, remove duplicates, classify each file (packshot, label, lifestyle, logo, texture), cut packshots out of their backgrounds, read labels with OCR (ingredients, FSSAI number, net weight, the name printed on the jar). | **Pending.** The Drive folder could not be opened (see §8). |
| 4. Synthesis | All of the above | The model writes `brand.md`, `identity.json` and `products.json`. Each fact carries its source and a confidence level. Gaps are listed, not guessed. | Draft in §6. |
| 5. Owner review | One page | One page shows the vault: palette swatches, fonts, product grid, voice samples, "things we will never say", and the gaps as questions. The owner confirms or corrects each section. A confirmed fact is marked `owner`, and that beats any later crawl. | Not built yet. |

Rule: **never guess a gap.** If the founding story is not on the site, the vault says "unknown, ask", and the creative brain must not make one up.

## 3. What is in the vault

```
brands/<slug>/
  brand.md          story, positioning, audience, voice (do/don't + verbatim lines), content pillars
  identity.json     colours (role → hex), fonts, logo files, label motifs, photo style, layout rules
  products.json     catalogue: name, name on jar, price per size, ingredients, category, flavour words, images
  proof.json        rating, review quotes (with names and permission state), stats ("14 flavours")
  rules.md          hard rules: claims we may not make, words we avoid, things that must look exact
  social.json       accounts, past posts, what performed (filled from Instagram later)
  assets/
    index.json      every file: kind, product, angle, background, cut-out path, usable-for
    raw/            originals, untouched
    cut/            transparent PNG packshots
  sources.json      where each fact came from, when, and whether the owner confirmed it
  calendar.json     dates that matter for this brand (festivals, launches, sales)
```

Plain files, not a database. This matches how runs already live in `./runs/`. The agent can read and diff them, and the owner can edit them by hand. Default location: `~/.config/factory/brands/<slug>/`, so every project folder can use the same brand. `FACTORY_CONFIG_DIR` moves it, as it already moves keys.

## 4. How a run uses the vault

`/factory:make --brand rajawadu <idea or nothing>`

| Stage today | What changes with a brand |
| --- | --- |
| brief | The brief starts from `brand.md`, the product picked and `calendar.json`. With no idea given, the agent proposes three from the content pillars plus the next date on the calendar. |
| research | Skips what the vault already knows. Researches only the topic (for example "why mukhwas after meals"). |
| concepts / judge | The judge gets a new axis: **on-brand**. The voice matches and the product appears correctly. Any rule in `rules.md` broken = reject. |
| look / style | The brand palette and fonts replace the default style pack. Cut-paper and the other looks stay, recoloured to the brand. |
| assets | **Real product images are composited, never redrawn.** A scene that needs the jar uses `assets/cut/`. The image model may draw the world around the jar (hands, brass bowl, table, spices) but never the jar or label. |
| gates | New **label gate**: the jar in each frame must match its source cut-out (perceptual hash plus an OCR check of the product name). New **claims gate**: script text is checked against `rules.md`. |
| end card | Logo, handle, the price from `products.json` and "rajawadu.com", instead of "Follow for more". |

This is the biggest change from phase 1. The explainer engine draws everything. Brand content must put the client's real product on screen, untouched, inside a designed 2D world. The cut-out layer system we already have (2.5D layers) fits this well: a real jar PNG is one more layer.

## 5. Content the vault unlocks (Rajawadu)

These are ideas to test the system, not a content calendar.

1. **Ingredient breakdown.** "What is actually in Gujarati Royal Mukhwas?" The jar opens, and each seed (fennel, sesame, coriander) flies out as an illustrated card with one line about it. This uses the explainer engine as it is.
2. **The ritual explainer.** "Why every Indian home keeps a mukhwas bowl by the door." Culture and history, ending on the product. This is the most shareable format, and it is close to what the engine already does well.
3. **Pick a mood.** The site already uses "Pick a mood. Meet your match." Four moods (sweet, chatpata, fruity, fresh) each resolve to a product. This works as a reel or a carousel.
4. **Uttarayan (14 Jan 2027).** It is three weeks away, and it is a Gujarati festival for a Gujarati-rooted brand: kites, chikki, terrace food, and mukhwas after the meal. This is the timely test.
5. **Wedding season gifting.** Hampers, the 900 g pack, and the "Wedding-table assortments" line from the product page.
6. **Review-led.** "Reminds me of the mukhwas kept at my nani house." A real review becomes the hook, then the product. Use it only with a review the owner confirms we may quote.

Language: the site is English with Gujarati/Hindi food words ("chatpata", "khatta meetha"). Gujarati voice through Sarvam exists already and suits options 2 and 4.

## 6. Rajawadu draft vault (from the website and Instagram)

**Known (source: website, 2026-12-21)**

- Tagline: "Bold flavours, Timeless tradition". Homepage line: "The after-meal ritual, reintroduced".
- Positioning: mukhwas, paan-inspired sweets, fruit treats and chatpata golis, sold online across India. Supari-free. 100% vegetarian.
- Range pillars: classic mukhwas, paan-inspired sweets, fruit and amla treats, spice-led golis.
- Catalogue: 14 products at ₹199 to ₹299 for 300 g; 600 g saves 5% and 900 g saves 10%. Free delivery from ₹250, otherwise ₹49.
- Name on the jar differs from the website name for at least two products: Premium Masala Amla's jar says "Chatpata Amla", and Premium Imli Goli's jar says "Khatti Imli…". The video must use the jar name when the jar is on screen.
- Proof: 4.8★ across 50 verified reviews.
- Voice: warm, short, with line breaks and em-dashes. Plain reassurance ("Tradition doesn't have to feel stuck in time."), light play ("Pass the jar."), Indian English with food words left in Hindi/Gujarati.

**Identity (source: theme CSS and logo)**

| Role | Hex | Name |
| --- | --- | --- |
| primary | `#b34224` | terracotta |
| deep | `#7a2918` | |
| ink | `#2f1d16` | dark brown |
| base | `#fbf7f0` | cream |
| surface-alt | `#f1e9dc` | |
| gold | `#d5a349` / `#efbe5d` | |
| sage | `#66705c` | |

- Website font: Manrope. Logo wordmark: a red italic serif, with a line-art star anise and cloves above it. The logo's font is not on the website; ask for the logo source file.
- Packaging: clear round PET jar, black cap, mustard-yellow wrap label with a repeated motif, and a white scalloped name panel.
- Photography: warm textured terracotta wall, stone surface, raking sunlight, a brass bowl with the real product in front of the jar.

**Rules (draft, to be confirmed)**

- No medical claims. The blog says "acidity & bloating" and "Ayurvedic benefits", but ads and reels fall under stricter FSSAI and ASCI rules. Allowed: "after-meal", "traditional digestive", flavour words. Not allowed: "cures", "treats", "relieves acidity".
- Never redraw the jar or label. Never change a price; take it from `products.json` on the day of the run.

**Gaps (ask the owner)**

1. Founder and origin story: who, where, since when. None of it is on the site.
2. Target customer: age, city, gifting or self-purchase, NRI or not.
3. Fix the website: it links `@rajawadu`, but the account is `@rajawaduofficial` (confirmed).
4. Instagram captions and which posts did well.
5. FSSAI licence number (from the label scan).
6. The logo source file and font.
7. Permission to quote named reviewers.

## 7. Build order

Each item is one PR, in the same stacked style as phase 1.

| # | PR | Done when |
| --- | --- | --- |
| V1 | Vault format and loader (`scripts/brand/`), schema checks, `sources.json` | A vault folder validates; `/factory:brand show rajawadu` prints it. |
| V2 | Website intake: Woo/Shopify/sitemap catalogue, CSS tokens, logo | Rajawadu's catalogue and palette are created with no hand edits. |
| V3 | Asset intake: folder or Drive, HEIC conversion, classify, cut-outs, label OCR, `index.json` | Every Rajawadu jar has a clean cut-out and OCR'd label text. |
| V4 | Owner review page and confirm/correct flow | The owner can fix a fact, and the fix survives the next crawl. |
| V5 | Run integration: `--brand`, brand palette in look/style, composited real packshots, brand end card | One Rajawadu reel (idea 1) renders with the real jar. |
| V6 | Gates: label fidelity and claims | A deliberately redrawn jar or a "cures acidity" line fails the run. |
| V7 | Instagram intake (Graph API or owner export) and `social.json` | Past posts and their performance feed the brief. |

V1 to V3 can be built now. V5 is the proof that matters: one Rajawadu reel at the approved-video bar, with the real jar on screen.

## 8. Decisions for the owner

1. **Vault location:** one global folder per machine (`~/.config/factory/brands/`), or inside the project folder so it can go in git? Proposed: global by default, with a `--here` option.
2. **Instagram access:** build Graph API OAuth now, or accept a pasted list of post links for v1? Proposed: pasted links for v1.
3. **Static posts:** phase 1 is video only. Pick-a-mood and gifting work just as well as carousels. Stay video-only for the first Rajawadu test? Proposed: yes.
4. **Drive access:** the Drive connector in this session cannot open the folder `1N4bCHQ8Szqw9qKTXao_lWAJa5ySSKg6k`. The link is on the second Google account (`/u/1/`). Either share the folder with the connected account, or download it to a local folder and pass that path. The intake should accept a local folder anyway, because most owners will have one.
