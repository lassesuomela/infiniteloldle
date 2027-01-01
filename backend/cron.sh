#!/usr/bin/env bash
set -eu

BASE_DIR="$(cd "$(dirname "$0")" && pwd)"

export $(grep -v '^#' "$BASE_DIR/.env" | xargs)

# Tells the Sentry cron monitor "data-import" how the run went. It also alerts
# when a run never starts, which the scripts can't report themselves.
check_in() {
  [[ "${SENTRY_DSN:-}" =~ ^(https?)://([^:@]+)(:[^@]*)?@([^/]+)/([0-9]+)$ ]] || return 0
  local url="${BASH_REMATCH[1]}://${BASH_REMATCH[4]}/api/${BASH_REMATCH[5]}/cron/data-import/${BASH_REMATCH[2]}/"
  curl -fsS -m 10 --retry 2 -o /dev/null "$url?status=$1" || echo "Sentry check-in failed" >&2
}
finish() {
  if [ "$1" -eq 0 ]; then check_in ok; else check_in error; fi
}
trap 'finish $?' EXIT
check_in in_progress

cd "$BASE_DIR"

# tsx and prisma are dev dependencies, which NODE_ENV=production would leave out.
npm ci --include=dev
npm run db:gen

status=0
for script in saveNewChampions saveNewSkins saveNewAbilities saveNewItems; do
  DATABASE_URL="$DATABASE_URL_CRON" npx --no-install tsx "cron/scripts/$script.ts" || status=1
done

# Also after a failure: rows that were saved need their pictures in the image.
"$BASE_DIR/restart.sh"

exit "$status"
