#!/usr/bin/env bash
# Throwaway MySQL/Redis/API stack for the agentic loop (compose project loldle-agent, MySQL on 127.0.0.1:3307).
# Only ever touches loldle-agent-* containers and the loldle-agent-mysql-data volume.
#
#   test                  rebuild the API image, fresh DB from backend/mysql-docker/db.sql, run npm test + typecheck inside it
#   e2e [playwright args] same fresh stack with the API on 127.0.0.1:${E2E_API_PORT:-8082}, then run Playwright in frontend/
#   load [--cold]         API on 127.0.0.1:8082 held to the production server's size, for load tests; --cold empties
#                         the stored pictures. Keeps the database and pictures of an earlier load run
#   reset [--sql <file>]  drop the DB volume and re-seed from db.sql or <file>
#   exec-sql <file>       apply a SQL file to the agent DB (prisma db execute)
#   diff                  print the SQL that takes the agent DB to backend/prisma/schema.prisma (prisma migrate diff)
#   query "<sql>"         run SQL with the mysql client inside the agent DB container and print the result
#   placeholders [--root <dir>]
#                         write tiny placeholder .webp files at every image path the agent DB refers to
#                         (default root: repo; never overwrites; used by the CI e2e job, which has no game images)
#   url                   print the host connection URL
#   down                  stop and remove the stack and its volume
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="$ROOT/scripts/agent/docker-compose.agent.yml"
E2E_COMPOSE_FILE="$ROOT/scripts/agent/docker-compose.agent.e2e.yml"
# Must match docker-compose.agent.yml.
PASSWORD="agent-throwaway"
HOST_URL="mysql://root:${PASSWORD}@127.0.0.1:3307/loldle"
LOAD_COMPOSE_FILE="$ROOT/scripts/agent/docker-compose.agent.load.yml"
DEFAULT_SEED="$ROOT/backend/mysql-docker/db.sql"

compose() {
  docker compose -p loldle-agent -f "$COMPOSE_FILE" "$@"
}

compose_e2e() {
  docker compose -p loldle-agent -f "$COMPOSE_FILE" -f "$E2E_COMPOSE_FILE" "$@"
}

compose_load() {
  docker compose -p loldle-agent -f "$COMPOSE_FILE" -f "$E2E_COMPOSE_FILE" -f "$LOAD_COMPOSE_FILE" "$@"
}

abs_path() {
  local f="$1"
  [[ -f "$f" ]] || { echo "agent-stack: file not found: $f" >&2; exit 2; }
  echo "$(cd "$(dirname "$f")" && pwd)/$(basename "$f")"
}

cmd_test() {
  export SEED_SQL="$DEFAULT_SEED"
  compose down -v --remove-orphans
  compose up --build -d --wait --wait-timeout 300
  local rc=0
  echo "== npm test (loldle-agent-api) =="
  docker exec loldle-agent-api npm test || rc=1
  echo "== npm run typecheck (loldle-agent-api) =="
  docker exec loldle-agent-api npm run typecheck || rc=1
  if [[ $rc -ne 0 ]]; then
    echo "== container logs =="
    compose logs --no-color --tail 200 || true
  fi
  echo "agent-stack test: exit=$rc"
  return $rc
}

cmd_e2e() {
  export SEED_SQL="$DEFAULT_SEED"
  export E2E_API_PORT="${E2E_API_PORT:-8082}"
  compose_e2e down -v --remove-orphans
  local rc=0
  # A failed build or healthcheck still prints the container logs and the exit line that CI looks for.
  compose_e2e up --build -d --wait --wait-timeout 300 || rc=$?
  if [[ $rc -eq 0 ]]; then
    echo "== playwright test (frontend) =="
    (cd "$ROOT/frontend" && E2E_API_URL="http://127.0.0.1:${E2E_API_PORT}/api" npx playwright test "$@") || rc=$?
  fi
  if [[ $rc -ne 0 ]]; then
    echo "== container logs =="
    compose_e2e logs --no-color --tail 200 || true
  fi
  echo "agent-stack e2e: exit=$rc"
  return $rc
}

cmd_load() {
  if [[ $# -gt 1 || ( $# -eq 1 && "$1" != "--cold" ) ]]; then
    echo "usage: agent-stack.sh load [--cold]" >&2
    exit 2
  fi
  export SEED_SQL="$DEFAULT_SEED"
  export E2E_API_PORT="${E2E_API_PORT:-8082}"
  compose_load up --build -d --wait --wait-timeout 300
  if [[ "${1:-}" == "--cold" ]]; then
    docker exec loldle-agent-api sh -c 'rm -rf /app/picture-cache/*'
    # The pictures in memory and the background filler start over too.
    compose_load restart loldle-agent-api
    compose_load up -d --wait --wait-timeout 300
  fi
  echo "agent-stack load: API on http://127.0.0.1:${E2E_API_PORT}"
}

cmd_reset() {
  local seed="$DEFAULT_SEED"
  if [[ "${1:-}" == "--sql" ]]; then
    seed="$(abs_path "${2:?--sql needs a file}")"
  fi
  export SEED_SQL="$seed"
  compose down -v --remove-orphans
  compose up -d --wait --wait-timeout 300 loldle-agent-mysql
  echo "agent-stack reset: seeded from $seed"
}

cmd_exec_sql() {
  local file
  file="$(abs_path "${1:?usage: agent-stack.sh exec-sql <file>}")"
  (cd "$ROOT/backend" && npx prisma db execute --file "$file" --url "$HOST_URL")
}

cmd_diff() {
  (cd "$ROOT/backend" && npx prisma migrate diff --from-url "$HOST_URL" --to-schema-datamodel prisma/schema.prisma --script)
}

cmd_query() {
  local sql="${1:?usage: agent-stack.sh query \"<sql>\"}"
  docker exec -i loldle-agent-mysql mysql -uroot "-p${PASSWORD}" --table loldle -e "$sql" 2> >(grep -v "Using a password" >&2)
}

# 16x16 grey WebP: sharp crops splash clues to 50 %, so the placeholder must stay well above 2x2.
PLACEHOLDER_WEBP_B64="UklGRiQAAABXRUJQVlA4IBgAAABQAQCdASoQABAAAUAmJaQABHQAAORAAAA="

cmd_placeholders() {
  local root="$ROOT"
  if [[ $# -eq 2 && "$1" == "--root" ]]; then
    root="$2"
  elif [[ $# -ne 0 ]]; then
    echo "usage: agent-stack.sh placeholders [--root <dir>]" >&2
    exit 2
  fi
  if [[ ! -d "$root" ]]; then
    echo "agent-stack placeholders: root is not a directory: $root" >&2
    exit 2
  fi
  root="$(cd "$root" && pwd)"
  if [[ "$(docker inspect -f '{{.State.Running}}' loldle-agent-mysql 2>/dev/null || true)" != "true" ]]; then
    echo "agent-stack placeholders: loldle-agent-mysql is not running; run scripts/agent/agent-stack.sh reset first" >&2
    exit 2
  fi

  local sql="
    SELECT 'backend/images/champions/splash', CONCAT(c.championKey, '_', s.\`key\`) FROM skins s JOIN champions c ON c.id = s.championId
    UNION ALL SELECT 'backend/images/champions/abilities', CONCAT(c.championKey, '_', a.\`key\`) FROM abilities a JOIN champions c ON c.id = a.championId
    UNION ALL SELECT 'backend/old_items', old_item_key FROM old_items
    UNION ALL SELECT 'frontend/public/old_items', old_item_key FROM old_items
    UNION ALL SELECT 'frontend/public/champions', championKey FROM champions
    UNION ALL SELECT 'frontend/public/40_40/champions', championKey FROM champions
    UNION ALL SELECT 'frontend/public/items', CAST(itemId AS CHAR) FROM items
    UNION ALL SELECT 'backend/items', CAST(itemId AS CHAR) FROM items"
  local rows
  rows="$(docker exec loldle-agent-mysql mysql -uroot "-p${PASSWORD}" -N -B loldle -e "$sql" 2> >(grep -v "Using a password" >&2))"

  local dir name
  while IFS=$'\t' read -r dir name; do
    [[ -z "$dir" ]] && continue
    if [[ "$dir" == "frontend/public/items" || "$dir" == "backend/items" ]]; then
      [[ "$name" =~ ^[0-9]+$ ]] || { echo "agent-stack placeholders: invalid item id: $name" >&2; exit 1; }
    else
      [[ "$name" =~ ^[A-Za-z0-9_()-]+$ && "$name" != "NULL" ]] || { echo "agent-stack placeholders: invalid key: $name" >&2; exit 1; }
    fi
  done <<< "$rows"

  local wrote=0 kept=0
  while IFS=$'\t' read -r dir name; do
    [[ -z "$dir" ]] && continue
    mkdir -p "$root/$dir"
    if [[ -e "$root/$dir/$name.webp" ]]; then
      kept=$((kept + 1))
    else
      printf '%s' "$PLACEHOLDER_WEBP_B64" | base64 -d > "$root/$dir/$name.webp"
      wrote=$((wrote + 1))
    fi
  done <<< "$rows"
  echo "agent-stack placeholders: wrote $wrote, kept $kept"
}

case "${1:-}" in
  test) cmd_test ;;
  e2e) shift; cmd_e2e "$@" ;;
  reset) shift; cmd_reset "$@" ;;
  exec-sql) shift; cmd_exec_sql "$@" ;;
  diff) cmd_diff ;;
  query) shift; cmd_query "$@" ;;
  placeholders) shift; cmd_placeholders "$@" ;;
  url) echo "$HOST_URL" ;;
  load) shift; cmd_load "$@" ;;
  down) compose_load down -v --remove-orphans ;;
  *)
    sed -n '2,17p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
    exit 2
    ;;
esac
