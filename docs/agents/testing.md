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

## Logging in tests

The logger is `silent` under `NODE_ENV=test`. Set `LOG_LEVEL=debug` to see output while debugging. Assert on logs by spying on `logger` from `configs/logger.ts` (`jest.spyOn(logger, "debug")`), not on `console`. Don't change `logger.level` in a test: pino replaces its level methods then and drops the spy.

## Type checking

Backend tests are part of `tsconfig.json`, so `npm run typecheck` checks them with the same strict settings as the source. `npm run build` compiles with `tsconfig.build.json`, which excludes `tests/`. ts-jest only transpiles, so a type error never fails `npm test`; only typecheck catches it.

## Writing tests

Use `async`/`await` with supertest, not the `done` callback the existing tests use. Import modules with `import`, not `require`, so they're typed. Wrap repository lookups the test relies on in `defined()` from `tests/helpers/defined.ts` instead of using `!`.
