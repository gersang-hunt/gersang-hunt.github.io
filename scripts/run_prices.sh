#!/usr/bin/env bash
set -euo pipefail
phase="$1"
rc=0
timeout -k 10s "$2" python3 scripts/price_job.py "$phase" || rc=$?
if [[ "$rc" == 124 || "$rc" == 137 ]]; then
  python3 scripts/price_job.py "$phase" --timeout || true
fi
# Failed steps publish status only. Never push a half-written snapshot.
git config user.name "gersang-hunt-bot"
git config user.email "gersang-hunt-bot@users.noreply.github.com"
git add price-status.json
if [[ "$rc" == 0 ]]; then git add prices-latest.json; fi
if ! git diff --quiet --cached; then
  git commit -m "주작 시세 $phase · $(date -u '+%Y-%m-%d %H:%M') UTC"
  git fetch origin main
  git rebase origin/main
  git push origin HEAD:main
fi
exit "$rc"
