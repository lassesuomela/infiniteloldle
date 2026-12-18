---
description: Implement a feature or bugfix: plan → human approval → test-first implementation → one review → handoff.
argument-hint: '"<task>"'
---

Task: `$ARGUMENTS`

You do the work yourself in this session. The only subagent is one `reviewer` at the end. Read `docs/agents/agentic-loop.md` for the commands, the agent stack and the schema-change steps.

**Never:** `git push`, `gh`, open a PR, merge, `docker compose` on `backend/` files, `prisma migrate dev/reset/deploy`, `db push`, or anything against a database other than the agent stack. Never read `.env` files, `*bak.sql`, `*.pem` or `*.key`.

## 1. Start

`git status --porcelain` must be empty; if not, stop and tell the human. Note `baseSha` = `git rev-parse HEAD`, then `git switch -c agent/<short-slug>`.

## 2. Plan, then stop

Read `AGENTS.md`, the package `AGENTS.md` for each package in scope, and only the `docs/agents/*.md` the task needs. Read the code you'll change. Then write `.agent/<short-slug>/plan.md` (gitignored), keeping it short:

- **Goal** (1–2 sentences) and **non-goals**
- **Acceptance criteria**, each testable
- **Tests** to write first (file + what each asserts, including the relevant edge cases: 400/401/404, empty list, missing Redis key)
- **Files** to change, and any legacy code you'll migrate because you're touching it
- **Schema / Redis keys / `GameTypes` / new dependencies / infra changes**: "none", or what and why
- **Production rollout**: "merge only", or ordered steps for the human
- **Open questions**

Show the plan in chat and **wait for approval**. Destructive or renaming migrations, Redis key or `GameTypes` changes, new production dependencies and changes to `.github/`, Docker, compose, nginx, `restart.sh` or `cron.sh` each need explicit approval.

## 3. Implement test-first

For each acceptance criterion: write the test, run it and see it fail on an assertion (not an import error), then write the code until it passes. Don't weaken or skip tests to get green. Follow the package AGENTS.md rules, not the surrounding legacy code. For schema changes, follow "Schema changes" in `docs/agents/agentic-loop.md`.

Commit in logical steps, staging files by explicit path (never `git add -A` / `git add .` / `git commit -a`).

Update docs (`README.md`, `*/AGENTS.md`, `docs/agents/*`, `.env.example`) if behavior, env vars, commands or Redis keys changed.

## 4. Check

In every package you touched:

- backend: `npm run typecheck`, `npm test -- tests/unit`, and from the repo root `scripts/agent/agent-stack.sh test` if routes, models, DB or Redis code changed
- frontend: `npm run typecheck`, `npm test`, `npm run build`

Fix until green. If something was already failing on `baseSha`, say so; don't fix unrelated failures.

## 5. Review (one subagent)

Dispatch the `reviewer` agent once with: `baseSha`, the branch name and the plan path. Don't add your own summary. Fix the BLOCKER/MAJOR findings yourself and re-run step 4. Dispatch the reviewer a second time only if a fix was substantial (new logic, not a one-liner), and never a third time; escalate to the human instead.

## 6. Hand off

End with:

- branch name and commits (`git log --oneline <baseSha>..HEAD`)
- check results (command → pass/fail)
- review outcome and anything you deliberately didn't fix
- a PR description in the `docs/agents/pull-requests.md` format
- for schema changes: the production SQL, the rollback SQL and the step order

Say plainly that the human pushes, opens the PR, applies any production SQL and merges, and that merging deploys.
