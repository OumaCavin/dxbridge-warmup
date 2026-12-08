#!/usr/bin/env bash
# Publish the static site to the gh-pages branch that GitHub Pages serves.
#
# The site is served from the gh-pages branch of this repository, so the
# deployed files are a copy of the same files that live on main. This script
# copies the static files across, commits them and pushes the branch.
#
# Usage: scripts/publish.sh
set -euo pipefail

BRANCH="gh-pages"
STATIC_FILES=(index.html styles.css src assets)

cd "$(dirname "$0")/.."

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

for item in "${STATIC_FILES[@]}"; do
  cp -r "$item" "$STAGE/"
done

if git show-ref --verify --quiet "refs/heads/$BRANCH"; then
  git checkout -q "$BRANCH"
  git rm -rqf . 2>/dev/null || true
else
  git checkout -q --orphan "$BRANCH"
fi

# Clear the working tree so only the static files are published.
find . -mindepth 1 -maxdepth 1 ! -name ".git" -exec rm -rf {} +
cp -r "$STAGE/." .

git add -A

if git diff --cached --quiet; then
  echo "Nothing to publish: the site on $BRANCH is already current."
else
  git commit -q -m "chore(pages): publish the static site from the gh-pages branch" -m "Copies the static files from main so that the deployed site and the
repository never drift apart.

Author: OumaCavin (Cavin Otieno Ouma) <cavin.otieno012@gmail.com>"
  git push -q --force origin "$BRANCH"
  echo "Published to $BRANCH."
fi

git checkout -q main
echo "Done. The site is at https://oumacavin.github.io/dxbridge-warmup/"
