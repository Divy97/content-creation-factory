# Bundled fonts

Noto Sans Devanagari and Noto Sans Gujarati, variable weight 100 to 900, SIL Open Font License 1.1
(https://openfontlicense.org). Copyright The Noto Project Authors (https://github.com/notofonts).

Each file is the script subset that Google Fonts serves (Devanagari U+0900-097F and its marks, Gujarati
U+0A80-0AFF and its marks), so it holds no Latin. Latin text in a caption comes from the next font in the stack.

Pinned source, fetched with a Chrome user agent from
`https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@100..900` (gstatic v33) and
`https://fonts.googleapis.com/css2?family=Noto+Sans+Gujarati:wght@100..900` (gstatic v27).
To refresh, read the `devanagari` and `gujarati` blocks of those sheets and download the woff2 url in each.
`scripts/scene/fonts.mjs` picks these files up by name, so keep the `NotoSans<Script>-Variable.woff2` pattern.
