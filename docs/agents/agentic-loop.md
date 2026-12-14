# Agentic loop

`/implement "<task>"` runs a feature or bugfix through fixed roles: plan → plan review → **human approval** → per slice: failing test (red) → code (green) → review → docs → independent verification → **human merge**. `/implement resume <run-id>` continues a run from its `state.json`.

The loop never pushes, opens PRs, merges or touches the production database. Merging to `main` deploys to production, so those steps are always the human's.

## Roles

Agent definitions are in `.claude/agents/`, and the orchestrator is `.claude/commands/implement.md`. Each role runs in a fresh subagent and gets only artifact paths, never another agent's reasoning.

| Role | Agent | Model | Writes |
| ---- | ----- | ----- | ------ |
| Orchestrator | `/implement` (main session) | Sonnet | `state.json`, `run-log.md`, `baseline.md` |
| Planner | `planner` | Opus | `plan.md` |
| Plan Reviewer | `plan-reviewer` | Opus | `plan-review.md` |
| Test Author | `test-author` | Sonnet | test files, stubs, red commit, `slices/S<n>/red.md` |
| Coder | `coder` | Sonnet | source files, green commit, `slices/S<n>/green.md` |
| Code Reviewer | `code-reviewer` | Opus | `slices/S<n>/review.md` |
| Security Reviewer | `security-reviewer` | Opus | `slices/S<n>/security-review.md` |
| Migration Reviewer | `migration-reviewer` | Opus | `slices/S<n>/migration-review.md` |
| Docs Writer | `docs-writer` | Haiku | docs commit, `docs.md`, `pr.md` |
| Verifier | `verifier` | Opus | `verification.md` |

The orchestrator upgrades some calls to a bigger model (see `implement.md`). Reviewers, the Planner and the Verifier are never downgraded.

## Run artifacts

Everything for a run lives in `.agent/runs/<run-id>/` (`run-id` = `YYYYMMDD-HHMM-<slug>`). `.agent/` is gitignored and never committed.

```
task.md  state.json  run-log.md  baseline.md
plan.md (plan.v1.md, …)  plan-review.md
slices/S1/{red.md, green.md, review.md, test-dispute.md?, security-review.md?, migration-review.md?}
evidence/{baseline,S1,final}/*.log
docs.md  pr.md  verification.md
```

Work happens on a local branch `agent/<run-id>`. Ask the human before deleting it.

**Evidence rule:** every check is saved as a log in `evidence/`, and its artifact records the command, cwd and exit code. Capture the command's own exit code with `cmd > log 2>&1; echo "exit=$?"`. Never read the exit code after `| tail`.

## Commands the loop uses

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

## Schema changes in a run

The Prisma migration history isn't baselined (the init migration is empty, and production has no `_prisma_migrations` table), so `prisma migrate dev`, `migrate reset`, `migrate deploy` and `db push` are not used. Instead:

1. Edit `backend/prisma/schema.prisma`.
2. `scripts/agent/agent-stack.sh reset` (DB = the current, pre-change `db.sql`).
3. `scripts/agent/agent-stack.sh diff > backend/prisma/migrations/<timestamp>_<name>/migration.sql`
4. `scripts/agent/agent-stack.sh exec-sql backend/prisma/migrations/<timestamp>_<name>/migration.sql`
5. Mirror the change in `backend/mysql-docker/db.sql`, then `npm run db:gen` in `backend`.
6. Proof: `reset` again and check that `diff` prints only `-- This is an empty migration.`

No new files in the legacy `backend/migrations/`. The production SQL is applied by the human at the merge gate.

## Specialist triggers

A specialist reviews a slice if the plan says so **or** the diff matches this table. Plans miss things.

| Specialist | Changed paths | Added code |
| ---------- | ------------- | ---------- |
| Security | `backend/app.ts`, `backend/middleware/`, `backend/routes/`, `backend/controllers/`, `backend/schemas/`, `backend/models/*Model.ts`, `backend/configs/db.ts`, any `package.json` / `package-lock.json`, any `Dockerfile`, `backend/docker-compose*.yml`, `frontend/nginx.conf`, `backend/*.sh`, `.github/`, any `.env.example`, `frontend/src/configs/`, `frontend/src/utils/` | `$queryRaw`, `$executeRaw`, `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, `new Function`, `child_process`, `exec(` |
| Migration | `backend/prisma/schema.prisma`, `backend/prisma/migrations/`, `backend/mysql-docker/`, `backend/migrations/`, `backend/cron/scripts/`, `backend/helpers/redisKeys.ts`, `backend/models/v2/gameTracking.ts` (if `GameTypes` changed) | |
| Docs | Always runs; may conclude "no docs change needed" with a reason | |

Check a diff against the table:

```sh
git diff --name-only <baseSha>..HEAD
git diff -U0 <baseSha>..HEAD -- . ':(exclude)*.md' | grep -E '^\+' | grep -v '^+++' \
  | grep -E '\$queryRaw|\$executeRaw|dangerouslySetInnerHTML|innerHTML|eval\(|new Function|child_process|exec\('
```

## Audits the Verifier runs

These replace hooks. The loop doesn't block edits as they happen; it detects violations from git history afterwards and refuses to verify the run.

**Red before green:** for every slice, a `test(<pkg>): S<n> red: …` commit comes before the first `S<n> green` commit, and it touches only test files and the planned stubs.

```sh
git log --reverse --format='--- %h %s' --name-only <baseSha>..HEAD
```

The Playwright suite lives in `frontend/e2e/**/*.e2e.ts` (game-mode specs in `frontend/e2e/games/`), which the `*.test.*` globs below don't match. For red and tamper checks on it, use `':(glob)frontend/e2e/**/*.e2e.ts'` as the pathspec. A plain `frontend/e2e/**/*.e2e.ts` pathspec misses the top-level specs.

**Tamper scan:** any hit in the first command fails the audit. Hits in the others must be justified by the plan.

```sh
# skipped/focused tests, suppressed type errors, any, weakened test config
git diff -U0 <baseSha>..HEAD -- . ':(exclude)*.md' | grep -E '^\+' | grep -v '^+++' \
  | grep -E '\.only\(|\.skip\(|\bxit\(|\bxdescribe\(|\b(it|test)\.todo\b|@ts-ignore|@ts-nocheck|@ts-expect-error|eslint-disable|\bas any\b|:\s*any\b|testPathIgnorePatterns|coverageThreshold|passWithNoTests'
# test config or strictness changed
git diff -U0 <baseSha>..HEAD -- '*jest.config.*' '*vite.config.*' '*vitest.config.*' '*tsconfig*.json'
# deleted test files, removed assertions
git diff --name-only --diff-filter=D <baseSha>..HEAD -- '*.test.*'
git diff -U0 <baseSha>..HEAD -- '*.test.*' | grep -E '^-' | grep -v '^---' | grep 'expect('
```

**Test files changed after their red commit:** `git log --format='%h %s' <red-sha>..HEAD -- <test file>` must be empty, or every later commit must be another red commit.

**Scope:** `git diff --stat <baseSha>..HEAD` matches the plan's expected files. Any path under `.agent/`, any `.env`, `*bak.sql`, `*.pem` or `*.key` fails the run.

## Human gates

1. **Plan approval:** after the Plan Reviewer approves, the orchestrator stops and shows `plan.md`.
2. **Merge:** after `Verdict: VERIFIED`, the orchestrator hands over the branch, `verification.md`, `pr.md`, and any production SQL, rollback SQL and step order. The human pushes, opens the PR, applies production migrations and merges.

The orchestrator also escalates to the human on retry limits, blocking questions, `CRITICAL` security findings it can't fix in the slice, irreversible migrations, Redis key or `GameTypes` changes, changes to `.github/`, Docker, compose, nginx, `restart.sh` or `cron.sh`, unapproved production dependencies, and anything touching `.env`, keys or `*bak.sql`.
