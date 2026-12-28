# CI, Docker & deployment

**Merging to `main` deploys to production.**

## GitHub Actions (`.github/workflows/`)

- `ci.yml` is a reusable workflow holding all checks. It has four parallel jobs:
  - `lint`: `npm ci` in the root, `backend/` and `frontend/` plus `npm run db:gen` (type-aware lint needs the types), then `npm run lint` (oxlint, warnings fail) and `npm run format:check` (Prettier). No secrets.
  - `frontend`: `npm ci`, typecheck, and a build of the production Docker image, which also runs the Vite build.
  - `backend`: writes `backend/.env` from `TEST_*` secrets, starts `docker-compose.test.yml` with `--wait`, runs tests and typecheck inside `loldle-api`, and prints the container logs if anything fails.
  - `e2e`: no secrets. Runs `scripts/agent/agent-stack.sh reset`, `placeholders` (grey stand-in `.webp` files, since CI has no game images) and `e2e` (Playwright against the agent stack), uploads the `playwright-traces` artifact on failure, and stops the stack with `down`. About 10–15 minutes.
- `backend.yml` (PRs to `main` and `beta`) calls `ci.yml`. The PR checks are `ci / lint`, `ci / frontend`, `ci / backend` and `ci / e2e`.
- `node.js.yml` (push to `main` touching `backend/` or `frontend/`) calls `ci.yml`, then deploys over SSH. `deploy` has `needs: ci`, so a failing `e2e` job blocks the deploy; re-run the failed job if it was flaky. The deploy fast-forwards the server checkout to exactly the tested commit (`git merge --ff-only <sha>`) and runs `backend/restart.sh`. Runs are queued (`concurrency: production-deploy`), so deploys never overlap or go out of order.

Put new checks in `ci.yml` so PRs and deploys stay in sync. Workflows use `permissions: contents: read`; widen them per job only when a step needs it.

## Docker

`backend/docker-compose.yml` defines the production stack:
- `loldle-frontend`: nginx serving the Vite build, also the reverse proxy for `/api` and for the versus websocket at `/socket.io/`. Config is in `frontend/nginx.conf`. TLS certs are mounted from the host. Each versus player holds two of nginx's `worker_connections`, and `worker_rlimit_nofile` must stay above that number, because the server's default is 1024 open files.
- `loldle-api`: Node 24. Rendered versus pictures are kept in the `loldle-pictures` volume, so a deploy doesn't lose them. It only holds copies, so it can be deleted; the API then makes them again while no game needs the renderer. Nothing is stored while the disk has less than 2 GB free
- `loldle-mysql`: built from `backend/mysql-docker`
- `loldle-redis`

`docker-compose.test.yml` is the same stack minus the frontend, used by CI. It uses the same container names as production and local development, so starting it locally replaces a running `loldle-mysql`.

`backend/restart.sh` (used by deploy and `cron.sh`) builds the images first and then runs `up -d`. The old containers keep serving until the new ones are ready, and a failed build leaves the old version running.

The server still uses the standalone `docker-compose` command. Keep using it in the server scripts unless you know the VPS has the `docker compose` plugin.

## Rules

- `.bak.sql` dumps, `.env` files and TLS keys (`*.pem`, `*.key`) stay on disk and gitignored. Never commit them or print them in CI logs.
- Pin third-party actions that get secrets to a commit SHA. First-party `actions/*` can use a major tag.
- Don't add `version:` to compose files; it's obsolete.
