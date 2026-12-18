# Agentic loop

`/implement "<task>"` (`.claude/commands/implement.md`) runs a feature or bugfix in the main session: plan → **human approval** → test-first implementation → package checks → one `reviewer` subagent (`.claude/agents/reviewer.md`) → handoff. The reviewer is the only subagent, and it reviews at most twice per run.

Work happens on a local branch `agent/<slug>`. The plan goes in `.agent/<slug>/plan.md` (gitignored). To continue an interrupted run, start a session on that branch and point it at the plan.

The loop never pushes, opens PRs, merges or touches the production database. Merging to `main` deploys to production, so those steps are the human's.

## Commands

| What | Command | Cwd |
| ---- | ------- | --- |
| Backend typecheck / build | `npm run typecheck` / `npm run build` | `backend` |
| Backend unit tests | `npm test -- tests/unit` (one file: `npm test -- <path>`) | `backend` |
| Backend full suite, like CI | `scripts/agent/agent-stack.sh test` | repo root |
| Frontend | `npm run typecheck`, `npm test`, `npm run build` | `frontend` |
| Frontend image, like CI | `docker build -t loldle-frontend:agent frontend` | repo root |
| Frontend e2e (Playwright) against the agent stack | `scripts/agent/agent-stack.sh e2e` | repo root |

`npx jest tests/unit` exits 1 even when every test passes, because the Redis mock logs after the tests finish. `npm test` adds `--forceExit`, so use that. There is no lint in either package.

## Agent stack

`scripts/agent/agent-stack.sh` runs a throwaway MySQL/Redis/API stack (compose project `loldle-agent`, `scripts/agent/docker-compose.agent.yml`). It only touches `loldle-agent-*` containers and the `loldle-agent-mysql-data` volume, so a running local `loldle-mysql` is left alone. **Never** start `backend/docker-compose.test.yml` for the loop: it reuses the `loldle-*` container names.

| Subcommand | Does |
| ---------- | ---- |
| `test` | Rebuilds the API image from `backend/Dockerfile`, seeds a fresh DB from `backend/mysql-docker/db.sql`, then runs `npm test` and `npm run typecheck` inside `loldle-agent-api` (like the CI backend job) |
| `e2e [playwright args]` | Recreates the stack with the API published on `127.0.0.1:${E2E_API_PORT:-8082}` (`scripts/agent/docker-compose.agent.e2e.yml` on top of the base compose file), then runs `npx playwright test` in `frontend/`. Exits with `agent-stack e2e: exit=<n>` |
| `reset [--sql <file>]` | Drops the DB volume and re-seeds from `db.sql` or `<file>` |
| `placeholders [--root <dir>]` | Writes tiny placeholder `.webp` files at every image path the DB refers to. Default root is the repo. Fills only missing files. CI uses it because it has no game images |
| `exec-sql <file>` | Applies a SQL file to the agent DB |
| `diff` | Prints the SQL that takes the agent DB to `prisma/schema.prisma` |
| `query "<sql>"` | Runs SQL in the agent DB and prints the result |
| `url` | Prints `mysql://root:agent-throwaway@127.0.0.1:3307/loldle` |
| `down` | Removes the stack and its volume |

Integration tests run inside the container because the legacy mysql2 pool (`configs/db.ts`) ignores ports and always connects on 3306.

## Schema changes

The Prisma migration history isn't baselined (the init migration is empty, and production has no `_prisma_migrations` table), so `prisma migrate dev`, `migrate reset`, `migrate deploy` and `db push` are not used. Instead:

1. Edit `backend/prisma/schema.prisma`.
2. `scripts/agent/agent-stack.sh reset` (DB = the current, pre-change `db.sql`).
3. `scripts/agent/agent-stack.sh diff > backend/prisma/migrations/<timestamp>_<name>/migration.sql`
4. `scripts/agent/agent-stack.sh exec-sql backend/prisma/migrations/<timestamp>_<name>/migration.sql`
5. Mirror the change in `backend/mysql-docker/db.sql`, then `npm run db:gen` in `backend`.
6. Proof: `reset` again and check that `diff` prints only `-- This is an empty migration.`
7. Prisma writes no down migration, so write the rollback SQL by hand and try it once with `exec-sql`. It goes in the handoff.

No new files in the legacy `backend/migrations/`. The production SQL is applied by the human at the merge gate.
