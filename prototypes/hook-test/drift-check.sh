#!/usr/bin/env bash
# usage: drift-check.sh <anchor.png> <pose.png>...   prints SSIM of the static top band vs the anchor; FAIL below 0.95
set -euo pipefail
anchor=$1; shift
for p in "$@"; do
  s=$(ffmpeg -i "$anchor" -i "$p" -filter_complex "[0]scale=941:1672,crop=941:234:0:0[a];[1]scale=941:1672,crop=941:234:0:0[b];[a][b]ssim" -f null - 2>&1 | grep -o "All:[0-9.]*" | cut -d: -f2)
  awk -v s="$s" -v p="$p" 'BEGIN{ printf "%s %s %s\n", (s<0.95?"FAIL":"ok"), s, p }'
done
