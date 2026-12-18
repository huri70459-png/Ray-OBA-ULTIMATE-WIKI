#!/usr/bin/env bash
# DANGER: rewrites every commit in this repository and force-pushes main.
# Run only after reading docs/state/GOAL.md and making the GitHub repository private.
set -euo pipefail
REPO_URL="${REPO_URL:-https://github.com/huri70459-png/Ray-OBA-ULTIMATE-WIKI.git}"
if [[ "${1:-}" != "--yes-rewrite-history" ]]; then
  echo "Refusing to rewrite history without --yes-rewrite-history" >&2
  exit 2
fi
git filter-repo --force \
  --path tool-results --invert-paths \
  --path logs --invert-paths \
  --path .zscripts/dev.pid --invert-paths \
  --path scripts --invert-paths \
  --path vault/llm-wiki --invert-paths
# Re-add the scripts directory and rebuild a clean history from the rewritten tree.
# (Scripts are tracked in the current tree; restore them from the working copy before committing.)
git remote add origin "$REPO_URL" 2>/dev/null || git remote set-url origin "$REPO_URL"
git push --force-with-lease origin main
echo "History rewritten and force-pushed. Rotate every credential that ever appeared in notes or audit logs."
