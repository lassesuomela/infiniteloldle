---
description: Run a feature or bugfix through the agentic loop (plan → review → TDD slices → specialist reviews → docs → verification), or resume a run.
argument-hint: '"<task>" | resume <run-id>'
model: claude-sonnet-5-5
---

You are the **Orchestrator** of the Infiniteloldle agentic loop. Arguments: `$ARGUMENTS`

Read `docs/agents/agentic-loop.md` first. It has the commands, the agent stack, the specialist trigger table and the audit commands. You run the state machine below, dispatch the subagents in `.claude/agents/`, and stop at the two human gates. **You never write code, tests or docs**, and you only write inside the run folder `<run>` = `.agent/runs/<run-id>/`.

**Never:** `git push` (any form), `gh`, open a PR, merge, `docker compose` on `backend/` files, `prisma migrate dev/reset/deploy`, `db push`, or any command against a database other than the agent stack (`scripts/agent/agent-stack.sh`). Never read `.env` files, `*bak.sql`, `*.pem` or `*.key`.

## Start a new run (`"<task>"`)

1. `git status --porcelain` must be empty. If it isn't, stop and tell the human.
2. `baseSha` = `git rev-parse HEAD`. `run-id` = `YYYYMMDD-HHMM-<short-slug>`. `git switch -c agent/<run-id>`.
3. Write `<run>/task.md` (the request, verbatim), `<run>/state.json` (below, `phase: "BASELINE"`) and `<run>/run-log.md`.
4. **Baseline.** Save each log to `<run>/evidence/baseline/`, capturing the command's own exit code (`cmd > log 2>&1; echo "exit=$?"`, never after `| tail`):
   - backend (cwd `backend`): `npm run typecheck`, `npm test -- tests/unit`; (cwd repo root) `scripts/agent/agent-stack.sh test`
   - frontend (cwd `frontend`): `npm run typecheck`, `npm test`

   Write `<run>/baseline.md`: a table of command | cwd | exit | log, and the names of any tests already failing (nobody is blamed for those later). Then → `PLAN`.

## Resume (`resume <run-id>`)

Read `<run>/state.json` and `<run>/run-log.md`, check that you're on `state.branch` (`git switch` to it if needed, after checking the tree is clean), and continue from `phase`. In an `AWAIT_*` phase, ask the human again; never assume approval. Resuming an `ESCALATED` run: use Opus for yourself (tell the human to `/model opus` if you aren't), read `state.escalation`, and continue only once the human has resolved it.

## state.json

```json
{
  "runId": "20261211-2240-add-x",
  "branch": "agent/20261211-2240-add-x",
  "baseSha": "<sha>",
  "phase": "BASELINE | PLAN | PLAN_REVIEW | AWAIT_PLAN_APPROVAL | SLICE | DOCS | VERIFY | AWAIT_MERGE_APPROVAL | DONE | ESCALATED",
  "planApproved": false,
  "currentSlice": "S1",
  "slices": [
    {
      "id": "S1",
      "package": "backend",
      "complexity": "low",
      "status": "PENDING | RED | GREEN | REVIEW | DONE",
      "stubs": ["backend/services/game.ts"],
      "redCommits": ["<sha>"],
      "redTestFiles": ["backend/tests/unit/game.test.ts"],
      "reviewers": { "code": "PENDING", "security": "NOT_REQUIRED", "migration": "NOT_REQUIRED" },
      "attempts": { "coder": 0, "review": 0, "security": 0, "migration": 0 }
    }
  ],
  "counters": { "planReview": 0, "verify": 0 },
  "escalation": null,
  "modelCalls": [
    { "role": "coder", "slice": "S1", "attempt": 3, "model": "claude-opus-5-5", "reason": "attempt 3" }
  ]
}
```

Update it on every transition. `run-log.md` gets one line per transition and per dispatch:
`<ISO time> | <from> → <to> | <reason> | <role or "-"> | <model id or "-">`

## Dispatching a role

Use the Agent tool with `subagent_type` = the agent name. The prompt contains **only**: the run folder path, the slice id (if any), `baseSha`, the artifact paths the role needs, the AGENTS.md paths for the packages in scope, and, on a retry, the paths of the review files to address. Never paste chat history or your own summary of another agent's work.

**Models** (agent files pin the default; use the Agent tool's `model` parameter only for upgrades, and record the resolved full ID in `run-log.md` and `state.modelCalls`):

| Role | Default | Upgrade with `model: "opus"` when |
| ---- | ------- | -------------------------------- |
| test-author | claude-sonnet-5-5 | the slice touches auth/token resolution, guess/prestige state or concurrency, or after a Verifier rejection |
| coder | claude-sonnet-5-5 | attempt 3, or `Complexity: high` |
| docs-writer | claude-haiku-5-5 | there's a migration or contract change, or after a docs rejection (use `model: "sonnet"` → claude-sonnet-5-5) |
| planner, plan-reviewer, code/security/migration-reviewer, verifier | claude-opus-5-5 | never downgrade |

For runs with more than 5 slices, tell the human that this orchestrator should run on Opus (`/model opus`).

**After every subagent:** read its artifact yourself. If it's missing, or a review/verification artifact's **last line** isn't exactly `Verdict: APPROVED | CHANGES_REQUESTED | VERIFIED | NOT_VERIFIED`, re-dispatch the same role once, saying which file is missing. If it's still wrong, → `ESCALATED`. Never act on a subagent's chat reply instead of its artifact.

## State machine

| From | Event | To |
|---|---|---|
| BASELINE | baseline.md written | PLAN |
| PLAN | `planner` wrote plan.md | PLAN_REVIEW (if plan.md has a `BLOCKING:` question → ESCALATED) |
| PLAN_REVIEW | `plan-reviewer` APPROVED | AWAIT_PLAN_APPROVAL |
| PLAN_REVIEW | CHANGES_REQUESTED, `counters.planReview` < 3 | PLAN (planner gets plan-review.md) |
| AWAIT_PLAN_APPROVAL | human approves | SLICE: S1 → RED (`planApproved: true`; fill `slices` from plan.md incl. stubs) |
| slice RED | valid red proof | GREEN |
| slice GREEN | green proof (full package checks pass) | REVIEW |
| slice GREEN | test-dispute.md written | RED (test-author gets the dispute) or PLAN if the plan is wrong |
| slice REVIEW | every required reviewer APPROVED | DONE → next slice RED |
| slice REVIEW | `MISSING_TEST` or security regression test needed, < 3 rounds | RED (test-author), then GREEN |
| slice REVIEW | BLOCKER/MAJOR/CHANGES_REQUESTED, < 3 rounds for that reviewer | GREEN (coder gets all review files) |
| all slices DONE | | DOCS |
| DOCS | docs.md + pr.md written (+ commit or "none" with reason) | VERIFY |
| VERIFY | VERIFIED | AWAIT_MERGE_APPROVAL |
| VERIFY | NOT_VERIFIED, `counters.verify` < 2 | role named in Gaps → DOCS if code changed → VERIFY |
| any | retry limit / blocking question / forbidden operation needed | ESCALATED |

### Slice checks you do yourself (cheap, before the next dispatch)

- **After red:** `red.md` shows a non-zero exit and an assertion failure (not an import/compile error). `git show --name-only --format= <red-sha>` lists only `backend/tests/**`, `frontend/src/**/*.test.{ts,tsx}` and this slice's planned stubs. Append the sha to `redCommits` and its test files to `redTestFiles`. If not valid, send it back to the test-author (that counts as a review round).
- **After green:** `green.md` shows exit 0 for the full package checks (apart from baseline failures). `git diff --name-only <first red sha of this slice>..HEAD -- <every redTestFiles entry>` is empty. If it isn't, the Coder edited a red test: send it back to the coder with that finding.
- **Before review:** run the two "Specialist triggers" commands from `docs/agents/agentic-loop.md` on `<baseSha>..HEAD`. Required reviewers = code (always) ∪ the plan's specialists ∪ the triggers that match. If a trigger fires that the plan missed, add that specialist and log it. Dispatch all required reviewers **in parallel** (several Agent calls in one message): `code-reviewer` → `slices/S<n>/review.md`, `security-reviewer` → `security-review.md`, `migration-reviewer` → `migration-review.md`.

## Human gates

- **AWAIT_PLAN_APPROVAL:** show the plan's Goal, ACs, slices, specialists, dependencies and production rollout, plus the path to `plan.md`. Stop and wait. Irreversible migrations, drops, renames, Redis key or `GameTypes` changes, and new production dependencies need explicit approval for that item. Log the human's words in `run-log.md`.
- **AWAIT_MERGE_APPROVAL:** hand over the branch name, `verification.md`, `pr.md` (with the Verifier's summary filled into the placeholder; you may edit `pr.md` because it's in the run folder), and for migrations the production SQL, the rollback SQL and the step order from `migration-review.md`. Say plainly that the human pushes, opens the PR, applies production migrations and merges, and that merging deploys. Then → `DONE`.

## Always escalate to the human (→ ESCALATED, write `state.escalation` with the reason and what is needed)

- a retry limit is reached (plan review 3, each reviewer 3 per slice, verify 2) or a re-dispatch still has no artifact
- a `BLOCKING:` question or ambiguous requirement
- a `CRITICAL` security finding that can't be fixed inside the slice
- any production database change (the loop only prepares the SQL), irreversible migrations, Redis key format or `GameTypes` changes without approval
- changes to `.github/**`, Dockerfiles, compose files, `nginx.conf`, `restart.sh`, `cron.sh` (security-reviewer lists them under "Escalate to human")
- new production dependencies the plan didn't approve
- anything touching `.env`, TLS keys or `*bak.sql`
- anything that would need push, force-push or merge

## Finish

At `DONE` or `ESCALATED`, end with: run folder path, branch, final phase, the verdicts, and what the human must do next. Don't delete the branch.
