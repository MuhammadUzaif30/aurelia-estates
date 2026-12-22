#!/usr/bin/env bash
# The guard's own clock, because GitHub's schedules can't be relied on. The hour comes from
# the wait timer of the "staging-clock" environment; without it the guard would restart
# itself non-stop, so this refuses to go on unless the timer is there.
#
#   infra/scripts/staging-clock.sh check   # is the timer set?
#   infra/scripts/staging-clock.sh start   # check, then start a guard run that waits an hour
set -euo pipefail

repo="${GITHUB_REPOSITORY:?}"
minutes=$(gh api "repos/$repo/environments/staging-clock" \
  --jq '[.protection_rules[] | select(.type == "wait_timer") | .wait_timer][0] // 0')
if [[ "$minutes" != 60 ]]; then
  echo "::error::The staging-clock environment needs a 60-minute wait timer (found: ${minutes:-none}). See docs/RUNBOOK.md."
  exit 1
fi

case "${1:-}" in
  check) echo "The guard's clock is set: $minutes minutes." ;;
  start)
    gh workflow run staging-guard.yml --repo "$repo" --ref main -f wait=true
    echo "The guard checks staging in $minutes minutes."
    ;;
  *) echo "Usage: staging-clock.sh check|start" >&2; exit 2 ;;
esac
