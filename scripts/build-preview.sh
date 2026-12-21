#!/usr/bin/env bash
# Rebuilds the preview in site/ from a commit of the private source repo alihamxa-bot/axiom-by-tradeling.
#
#   scripts/build-preview.sh [ref]        ref: branch, tag or SHA (default: stage)
#
# Needs: gh (signed in with access to the source repo), git, node >= 24, yarn 1.
# Then review `git status`, commit and push: the Pages workflow deploys site/ from main.
set -euo pipefail

REF="${1:-stage}"
SOURCE_REPO="alihamxa-bot/axiom-by-tradeling"
PAGES_URL="https://alihamxa-bot.github.io/axiom-by-tradeling-preview"
BASE="/axiom-by-tradeling-preview"
SLUGS=(ae-en ae-ar sa-en sa-ar)

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

echo "Fetching $SOURCE_REPO@$REF"
gh repo clone "$SOURCE_REPO" "$WORK/src" -- --quiet --no-checkout
git -C "$WORK/src" checkout --quiet "$REF"
SHA="$(git -C "$WORK/src" rev-parse HEAD)"

echo "Building $SHA"
(
  cd "$WORK/src"
  # Only the page build runs (no Next.js build, no server), so package install scripts are not needed.
  yarn install --frozen-lockfile --ignore-scripts --non-interactive --silent
  # Pre-renders /ae-en, /ae-ar, /sa-en, /sa-ar into apps/web/site/pages/ from apps/web/site/design/.
  yarn --silent workspace @axiom/web site
)

# GitHub Pages serves folders: public/ (assets) at the root, each page as <slug>/index.html, the 404 page as 404.html.
OUT="$WORK/out"
cp -R "$WORK/src/apps/web/public" "$OUT"
for slug in "${SLUGS[@]}"; do
  mkdir -p "$OUT/$slug"
  cp "$WORK/src/apps/web/site/pages/$slug.html" "$OUT/$slug/index.html"
done
cp "$WORK/src/apps/web/site/pages/404.html" "$OUT/404.html"

node "$HERE/scripts/postprocess.mjs" "$OUT" "$BASE" "$PAGES_URL"

rm -rf "$HERE/site"
cp -R "$OUT" "$HERE/site"
printf '%s\n' "$SHA" > "$HERE/SOURCE_COMMIT"
echo "site/ rebuilt from $SOURCE_REPO@$SHA"
