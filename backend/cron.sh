#!/usr/bin/env bash
set -eu

BASE_DIR="$(cd "$(dirname "$0")" && pwd)"

export $(grep -v '^#' "$BASE_DIR/.env" | xargs)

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
