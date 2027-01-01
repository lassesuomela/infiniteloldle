# Testing (backend)

Jest + ts-jest + supertest. Frontend testing notes are in [frontend/AGENTS.md](../../frontend/AGENTS.md).

## Kinds of tests

- `tests/unit/*.test.ts` are pure logic tests with no DB. Test new service-layer logic here, mocking the repositories.
- `tests/*.test.ts` are integration tests that call the real `app` through supertest. **They need a running MySQL** with the schema and seed data from `mysql-docker/db.sql` (see [database.md](database.md)). Use them to check routes end to end.
- `jest.setup.ts` mocks `node-schedule` and replaces `ioredis` with `ioredis-mock`, so Redis never needs to run.

## Running

```sh
# unit tests only (no DB); plain `npx jest tests/unit` exits 1 even when all pass
npm test -- tests/unit

# everything, exactly like CI (MySQL + Redis in Docker)
# note: replaces a local loldle-mysql container with the same name
docker compose -f docker-compose.test.yml up --build -d --wait
docker exec loldle-api npm test

# everything, without touching a local loldle-mysql (from the repo root)
scripts/agent/agent-stack.sh test
```

## Load testing versus

`tests/load/versus.ts` fills rooms with 2-10 bots each that play full games over the real websocket protocol. It prints latencies, errors and the API container's CPU and memory, writes the same with charts to `backend/load-reports/versus-<time>.html` (not in git; open it in a browser), and exits 1 when the p95 latency, the error share or dropped connections are over the limit. The bots also decrypt every first picture and check that each sharper stage arrives, in order and on time. Run it against the throwaway stack:

```sh
scripts/agent/agent-stack.sh e2e --list   # starts the stack with the API on 8082; --list runs no browser tests
cd backend
npm run load:versus                       # 25 rooms, about a minute; --help lists the options
npm run load:versus -- --rooms 200 --ramp 30
npm run load:versus -- --slow 0.1 --drops 0.05 --restart 20   # slow lines, lost connections, a deploy
../scripts/agent/agent-stack.sh down
```

- To compare two versions of the server, use the same `--seed` for both runs, so the rooms have the same sizes and play the same modes and modifiers. The pictures are still drawn at random.
- Rendering pictures is what runs out first, and a dev machine hides it. For capacity numbers hold the containers to the server's size, e.g. `docker update --cpuset-cpus 0,1 --memory 1100m --memory-swap 1100m loldle-agent-api`, and keep the bots off those cores with `taskset`.
- `--restart` restarts the `--api` container, so its picture cache starts empty again.
- Item rounds need `backend/items/` in the image (see [database.md](database.md)). Without it the server picks another mode instead. Placeholder images are far cheaper to render than the real ones, so use the real images for capacity numbers.
- It only accepts a loopback `--url`. It creates users and deletes them at the end, also after Ctrl+C, so don't point it at a database you care about. It reads the answers from the stack's Redis container.
- Each room gets its own fake `x-real-ip`, because one address may only have 32 connections and 4 rooms. That works only straight against the API, not through nginx, so nginx and Cloudflare aren't measured.
- The bots share the machine with the server. If the summary says "Unreliable", the bots were the bottleneck or the machine's clock jumped (WSL does that), so run it again.

## Logging in tests

The logger is `silent` under `NODE_ENV=test`. Set `LOG_LEVEL=debug` to see output while debugging. Assert on logs by spying on `logger` from `configs/logger.ts` (`jest.spyOn(logger, "debug")`), not on `console`. Don't change `logger.level` in a test: pino replaces its level methods then and drops the spy.

## Type checking

Backend tests are part of `tsconfig.json`, so `npm run typecheck` checks them with the same strict settings as the source. `npm run build` compiles with `tsconfig.build.json`, which excludes `tests/`. ts-jest only transpiles, so a type error never fails `npm test`; only typecheck catches it.

## Writing tests

Use `async`/`await` with supertest, not the `done` callback the existing tests use. Import modules with `import`, not `require`, so they're typed. Wrap repository lookups the test relies on in `defined()` from `tests/helpers/defined.ts` instead of using `!`.
