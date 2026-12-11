# Testing (backend)

Jest + ts-jest + supertest. Frontend testing notes are in [frontend/AGENTS.md](../../frontend/AGENTS.md).

## Kinds of tests

- `tests/unit/*.test.ts` are pure logic tests with no DB. Test new service-layer logic here, mocking the repositories.
- `tests/*.test.ts` are integration tests that call the real `app` through supertest. **They need a running MySQL** with the schema and seed data from `mysql-docker/db.sql` (see [database.md](database.md)). Use them to check routes end to end.
- `jest.setup.ts` mocks `node-schedule` and replaces `ioredis` with `ioredis-mock`, so Redis never needs to run.

## Running

```sh
# unit tests only (no DB)
npx jest --testPathIgnorePatterns /dist/ /node_modules/ tests/unit

# everything, exactly like CI (MySQL + Redis in Docker)
docker-compose -f docker-compose.test.yml up --build -d
docker exec loldle-api npm test
```

`jest.config.ts` doesn't ignore `dist/`. After `npm run build`, a plain `npm test` or `npx jest` also runs the compiled copies in `dist/tests/`, so pass `--testPathIgnorePatterns` as shown above or delete `dist/`.

## Writing tests

Use `async`/`await` with supertest, not the `done` callback the existing tests use.
