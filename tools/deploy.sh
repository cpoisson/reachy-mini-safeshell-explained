#!/usr/bin/env bash
# Upload the committed site/ to its Hugging Face Space. GitHub is the source: the commit must be pushed first.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[[ -z "$(git status --porcelain)" ]] || { echo "error: uncommitted changes" >&2; exit 1; }
git fetch --quiet origin main
[[ "$(git rev-parse HEAD)" == "$(git rev-parse origin/main)" ]] || { echo "error: HEAD is not origin/main; push first" >&2; exit 1; }
hf upload cpoisson/reachy-mini-safeshell-explained site . --repo-type space --delete '*' --commit-message "Deploy $(git rev-parse --short HEAD)"
