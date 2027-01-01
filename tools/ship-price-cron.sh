#!/usr/bin/env bash
set -euo pipefail

# This checkout is disposable. Keep the quote snapshot outside its working tree.
: "${RUNNER_TEMP:?A dedicated runner checkout is required}"
if [[ -n "$(git status --porcelain)" ]]; then
  echo 'The scheduled price job requires a clean checkout.' >&2
  exit 1
fi
export PRICE_SNAPSHOT="$RUNNER_TEMP/price-quotes.json"
export PRICE_JOB_TIME="$(node -p 'Date.now()')"
export PRICE_MISSING_MARKETS="$RUNNER_TEMP/price-missing-markets.txt"
export PRICE_ALARM="$RUNNER_TEMP/price-alarm.txt"
export PRICE_COMMIT_BODY="$RUNNER_TEMP/price-commit-body.txt"
export PRICE_MARKET="${PRICE_MARKET:-all}"

verify() {
  # Display data only (/all/today). A failure here must not hold back the prices.
  node tools/price-prev.js || { echo '::warning::price-prev.json was not updated.'; git checkout -- price-prev.json; }
  npm run verify
  git add -- reports reports.json price-flags.json price-prev.json
  if [[ -f price-refresh-state.json ]]; then git add -- price-refresh-state.json; fi
  node tools/check-price-cron-diff.js
}

gap="$(node -p 'require("./tools/price-sessions.js").calendarGap(Date.now()).join(", ")')"
if [[ -n "$gap" ]]; then echo "::warning::Missing market calendar: $gap. Add it to tools/price-sessions.js before year-end."; fi

for attempt in 1 2 3; do
  git fetch --no-tags origin main
  base="$(git rev-parse FETCH_HEAD)"
  git checkout --detach --force "$base"
  node tools/update-prices.js --write
  if [[ "$attempt" == 1 && -s "$PRICE_MISSING_MARKETS" ]]; then
    # Retry only unresolved symbols in the affected market(s), as recorded by the first pass.
    missing="$(cat "$PRICE_MISSING_MARKETS")"
    if [[ "$missing" == 'TH US' ]]; then missing=all; fi
    cp "$PRICE_COMMIT_BODY" "$RUNNER_TEMP/first-price-body.txt"
    sleep 20
    cp "$PRICE_MISSING_MARKETS" "$RUNNER_TEMP/first-missing.txt"
    # The first pass already holds good prices. A failed retry must not discard them.
    if PRICE_MARKET="$missing" PRICE_COMMIT_BODY="$RUNNER_TEMP/retry-price-body.txt" node tools/update-prices.js --write; then
      cat "$RUNNER_TEMP/first-price-body.txt" "$RUNNER_TEMP/retry-price-body.txt" > "$PRICE_COMMIT_BODY"
    else
      echo '::warning::Retry for missing quotes failed. Publishing the first pass.'
      cp "$RUNNER_TEMP/first-price-body.txt" "$PRICE_COMMIT_BODY"
      cp "$RUNNER_TEMP/first-missing.txt" "$PRICE_MISSING_MARKETS"
    fi
  fi
  if [[ -s "$PRICE_MISSING_MARKETS" ]]; then
    echo "::warning::Partial close refresh. Missing quotes in $(cat "$PRICE_MISSING_MARKETS")."
  fi
  verify
  if git diff --cached --quiet; then
    # Another writer may have changed only the queue while the quotes were fetched.
    git fetch --no-tags origin main
    [[ "$(git rev-parse FETCH_HEAD)" == "$base" ]] && exit 0
    continue
  fi
  count="$(git diff --cached --name-only -- 'reports/*.json' | wc -l | tr -d ' ')"
  { printf 'price: refresh %s symbols (%s)\n\n' "$count" "$(TZ=Asia/Bangkok date +%F)"; cat "$PRICE_COMMIT_BODY"; } > "$RUNNER_TEMP/price-commit-msg.txt"
  git commit -F "$RUNNER_TEMP/price-commit-msg.txt"
  if git push origin HEAD:main; then
    # The workflow then checks that the live site shows these dates.
    if [[ -n "${GITHUB_OUTPUT:-}" ]]; then echo "live=$(node tools/data-status.js)" >> "$GITHUB_OUTPUT"; fi
    exit 0
  fi
  git fetch --no-tags origin main
  if [[ "$(git rev-parse FETCH_HEAD)" == "$base" ]]; then
    echo 'Push failed without a competing commit.' >&2
    exit 1
  fi
  echo "main moved during refresh. Reapplying saved quotes to the latest reports (attempt $attempt)."
done

echo 'main kept moving while the verified price changes were being published.' >&2
exit 1
