#!/usr/bin/env bash
# One reusable GitHub issue whose body is a to-do list made by a scheduled job.
#   bash tools/ci-note.sh "<title>" <body file>
# Empty file: closes the open issue. Same text: does nothing. Other text: opens the issue, or edits it and adds a comment so watchers hear about it.
# Needs GH_TOKEN. Titles are fixed text from the workflow file, never fetched data.
set -euo pipefail
title="$1"; file="$2"
num="$(gh issue list --state open --limit 200 --search "in:title \"$title\"" --json number,title --jq "map(select(.title == \"$title\"))[0].number // empty")"
if [[ ! -s "$file" ]]; then
  if [[ -n "$num" ]]; then gh issue close "$num" --comment 'Nothing is due any more.'; fi
elif [[ -z "$num" ]]; then
  gh issue create --title "$title" --body-file "$file"
elif [[ "$(gh issue view "$num" --json body --jq .body | tr -d '\r')" != "$(cat "$file")" ]]; then
  gh issue edit "$num" --body-file "$file"
  gh issue comment "$num" --body 'The list changed. See the description above.'
fi
