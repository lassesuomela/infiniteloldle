# Infiniteloldle

Endless Wordle-style League of Legends guessing game: React + Vite frontend (`frontend/`) and Express + Prisma/MySQL + Redis backend (`backend/`). Each folder is a separate npm package with no root workspace, so run commands inside the package you're changing. The root `package.json` only holds lint and format tooling for the whole repo.

## Commands

| Task      | Backend (`cd backend`)                        | Frontend (`cd frontend`) |
| --------- | --------------------------------------------- | ------------------------ |
| Dev       | `npm run dev` (tsx watch)                     | `npm run dev` (Vite)     |
| Typecheck | `npm run typecheck`                           | `npm run typecheck`      |
| Test      | `npm test` (integration tests need MySQL)     | `npm test` (Vitest)      |
| Build     | `npm run build` (required before `npm start`) | `npm run build`          |

Before you finish, run typecheck, and tests where they exist, in every package you touched, plus `npm run lint` and `npm run format:check` in the repo root. CI runs all of them. Lint is type-aware, so it needs both packages installed and the Prisma client generated. A pre-commit hook (lefthook, installed by `npm ci` in the root) formats and lints staged files; don't bypass it with `--no-verify`.

Don't write comments that restate what the code or config already says. Only comment on a non-obvious *why*: a workaround, a constraint, or a surprising behaviour.

## Where to read next

The codebase is partly legacy, so **existing code is not a style guide**. Each package has its own rules, including a "Legacy → use instead" table:

- Changing anything in `backend/` → [backend/AGENTS.md](backend/AGENTS.md)
- Changing anything in `frontend/` → [frontend/AGENTS.md](frontend/AGENTS.md)

Read only what your task needs:

- Adding or changing a game mode across the stack → [docs/agents/game-modes.md](docs/agents/game-modes.md)
- Changing `prisma/schema.prisma`, migrations or data import → [docs/agents/database.md](docs/agents/database.md)
- Writing or running backend tests, or setting up the test DB → [docs/agents/testing.md](docs/agents/testing.md)
- Touching `.github/`, Docker, nginx or deployment → [docs/agents/deployment.md](docs/agents/deployment.md)
- Opening a PR or writing a PR description → [docs/agents/pull-requests.md](docs/agents/pull-requests.md)
- Running or changing the `/implement` agentic loop → [docs/agents/agentic-loop.md](docs/agents/agentic-loop.md)

## Agentic loop

`/implement "<task>"` runs a feature or bugfix through fixed agent roles: plan, plan review, test-first slices with code and security/migration review, docs, and independent verification. `/implement resume <run-id>` continues a run. Run artifacts and evidence logs go to `.agent/runs/<run-id>/` (gitignored), and the work is on a local branch `agent/<run-id>`.

It stops at two human gates: plan approval, and merge. The loop never pushes, opens PRs, merges or touches the production database; merging deploys, so a human does those. It uses a throwaway DB stack (`scripts/agent/agent-stack.sh`, port 3307) instead of your local `loldle-mysql`. Details: [docs/agents/agentic-loop.md](docs/agents/agentic-loop.md).
