#!/usr/bin/env bash
# usage: gen.sh <prompt-file> <out.png> [reference.png ...]
# Renders one image with Codex's built-in image tool (gpt-image-2) on the ChatGPT plan. No API key.
set -euo pipefail
prompt_file=$1; out=$2; shift 2
dir=$(cd "$(dirname "$out")" && pwd); out_abs="$dir/$(basename "$out")"
refs=(); for r in "$@"; do refs+=(-i "$r"); done
rm -f "$out_abs"
{ cat "$prompt_file"; printf '\n\nUse your built-in image generation tool to render exactly ONE image for this brief. Portrait 9:16 (1024x1536 or the closest supported). Save the final image to %s. Do not ask for confirmation. Do not substitute code, SVG or PIL drawings. If reference images are attached, treat them as style references only.\n' "$out_abs"; } \
 | codex exec --cd "$dir" -s workspace-write --skip-git-repo-check -m gpt-6.3-astra -c model_reasoning_effort=low --enable image_generation "${refs[@]}" - \
   > "logs/$(basename "$out" .png).log" 2>&1
test -s "$out_abs" && echo "ok $out_abs" || { echo "FAILED $out"; exit 1; }
