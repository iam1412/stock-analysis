#!/usr/bin/env bash
# One reusable GitHub issue per scheduled job, so a failed run is noticed without opening the Actions page.
#   bash tools/ci-issue.sh fail "<job name>"   opens the issue, or adds a comment to the open one
#   bash tools/ci-issue.sh ok   "<job name>"   closes the open issue
# Needs GH_TOKEN and RUN_URL. Optional HINT: fixed text about the usual cause, added to the message. Titles are fixed text from the workflow file, never fetched data.
set -euo pipefail
state="$1"; title="Scheduled job failed: $2"
num="$(gh issue list --state open --search "in:title \"$title\"" --json number --jq '.[0].number // empty')"
if [[ "$state" == 'fail' ]]; then
  msg="The latest run failed or reported a problem. Details: $RUN_URL"
  if [[ -n "${HINT:-}" ]]; then msg+=$'\n\n'"$HINT"; fi
  if [[ -n "$num" ]]; then gh issue comment "$num" --body "$msg"; else gh issue create --title "$title" --body "$msg"; fi
elif [[ -n "$num" ]]; then
  gh issue close "$num" --comment "The job works again. Run: $RUN_URL"
fi
