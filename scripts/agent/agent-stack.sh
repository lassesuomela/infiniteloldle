#!/usr/bin/env bash
# Throwaway MySQL/Redis/API stack for the agentic loop (compose project loldle-agent, MySQL on 127.0.0.1:3307).
# Only ever touches loldle-agent-* containers and the loldle-agent-mysql-data volume.
#
#   test                  rebuild the API image, fresh DB from backend/mysql-docker/db.sql, run npm test + typecheck inside it
#   e2e [playwright args] same fresh stack with the API on 127.0.0.1:${E2E_API_PORT:-8082}, then run Playwright in frontend/
#   reset [--sql <file>]  drop the DB volume and re-seed from db.sql or <file>
#   exec-sql <file>       apply a SQL file to the agent DB (prisma db execute)
#   diff                  print the SQL that takes the agent DB to backend/prisma/schema.prisma (prisma migrate diff)
#   query "<sql>"         run SQL with the mysql client inside the agent DB container and print the result
#   url                   print the host connection URL
#   down                  stop and remove the stack and its volume
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="$ROOT/scripts/agent/docker-compose.agent.yml"
E2E_COMPOSE_FILE="$ROOT/scripts/agent/docker-compose.agent.e2e.yml"
# Must match docker-compose.agent.yml.
PASSWORD="agent-throwaway"
HOST_URL="mysql://root:${PASSWORD}@127.0.0.1:3307/loldle"
DEFAULT_SEED="$ROOT/backend/mysql-docker/db.sql"

compose() {
  docker compose -p loldle-agent -f "$COMPOSE_FILE" "$@"
}

compose_e2e() {
  docker compose -p loldle-agent -f "$COMPOSE_FILE" -f "$E2E_COMPOSE_FILE" "$@"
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

case "${1:-}" in
  test) cmd_test ;;
  e2e) shift; cmd_e2e "$@" ;;
  reset) shift; cmd_reset "$@" ;;
  exec-sql) shift; cmd_exec_sql "$@" ;;
  diff) cmd_diff ;;
  query) shift; cmd_query "$@" ;;
  url) echo "$HOST_URL" ;;
  down) compose down -v --remove-orphans ;;
  *)
    sed -n '2,12p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
    exit 2
    ;;
esac
