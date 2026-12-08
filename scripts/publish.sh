#!/usr/bin/env bash
# Publish the static site to the gh-pages branch that GitHub Pages serves.
#
# The site is served from the gh-pages branch of this repository, so the
# deployed files are a copy of the same files that live on main. This script
# copies the static files across, commits them and pushes the branch.
#
# The work happens in a separate Git worktree so that the checkout that runs
# this script is never modified.
#
# Usage: scripts/publish.sh
set -euo pipefail

BRANCH="gh-pages"
STATIC_FILES=(index.html styles.css src assets)

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

WORK="$(mktemp -d)"
cleanup() {
  git -C "$ROOT" worktree remove --force "$WORK/site" >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

if git show-ref --verify --quiet "refs/heads/$BRANCH"; then
  git worktree add --quiet --detach "$WORK/site" "$BRANCH"
else
  git worktree add --quiet --detach "$WORK/site"
  git -C "$WORK/site" checkout --quiet --orphan "$BRANCH"
fi

cd "$WORK/site"

# Clear the site so that only the static files are published.
git rm -rqf . >/dev/null 2>&1 || true
find . -mindepth 1 -maxdepth 1 ! -name ".git" -exec rm -rf {} +

for item in "${STATIC_FILES[@]}"; do
  cp -r "$ROOT/$item" .
done

git add -A

if git diff --cached --quiet; then
  echo "Nothing to publish: the site on $BRANCH is already current."
else
  git commit -q -m "chore(pages): publish the static site from the gh-pages branch" -m "Copies the static files from main so that the deployed site and the
repository never drift apart.

Author: OumaCavin (Cavin Otieno Ouma) <cavin.otieno012@gmail.com>"
  git push --quiet --force origin "HEAD:$BRANCH"
  echo "Published to $BRANCH."
fi

echo "Done. The site is at https://oumacavin.github.io/dxbridge-warmup/"
