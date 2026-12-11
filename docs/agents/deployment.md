# CI, Docker & deployment

**Merging to `main` deploys to production.**

## GitHub Actions (`.github/workflows/`)

- `backend.yml` (PRs to `main`): builds the containers from `docker-compose.test.yml` and runs `npm test` inside `loldle-api`. It does **not** run typecheck or the frontend build. Those only run after merge.
- `node.js.yml` (push to `main` touching `backend/` or `frontend/`): frontend `build` + `typecheck`, then backend tests + typecheck in Docker, then deploys over SSH (`git pull` + `backend/restart.sh` on the VPS).
- `codeql.yml`: CodeQL for JS and Python.

## Docker

`backend/docker-compose.yml` defines the production stack:
- `loldle-frontend`: nginx serving the Vite build, also the reverse proxy for `/api`. Config is in `frontend/nginx.conf`. TLS certs are mounted from the host.
- `loldle-api`: Node 24
- `loldle-mysql`: built from `backend/mysql-docker`
- `loldle-redis`

`docker-compose.test.yml` is the same stack minus the frontend, used by CI.

## Legacy → use instead

| Legacy | Use instead |
| ------ | ----------- |
| `actions/checkout@v2`/`v3`, `setup-node@v3`, `codeql-action@v2` | Current major versions |
| A hand-downloaded `docker-compose` v1 binary in workflows | The preinstalled `docker compose` (v2 plugin) |
| `version: "3"` in compose files | Omit it, since it's obsolete |
| `.bak.sql` dumps and TLS keys (`frontend/*.pem`, `*.key`) committed to the repo | Never commit them. Keep secrets on the host or in GitHub secrets |
