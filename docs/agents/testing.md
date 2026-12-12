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

## Hygiene tests

Both packages have a test that compiles the source under `--strict --noImplicitAny` and fails on type errors, explicit `any`, and (backend) CommonJS `require`/`module.exports`.

| Package | File | Asserts | Run |
|---------|------|---------|-----|
| backend | `tests/unit/tsHygiene.test.ts` | Listed modules (helpers, cache, Prisma client, repositories) exist and are strict-clean ES modules with no `any` | `npm test -- tests/unit/tsHygiene` |
| frontend | `src/typeHygiene.test.ts` | Runs `tsc --noEmit --strict` and checks per-area files (store, utils, components, views, game components) have no diagnostics or `any`; only `store/hooks.ts` imports `useSelector`/`useDispatch`; switch reducers are gone; `tsconfig.json` has `strict: true` | `npm test -- typeHygiene` |

The per-area module lists in these tests are explicit, so a new file is not covered by those checks until it is added there. Three guards cover every file: the backend "no CommonJS or explicit any remains in backend sources" test, and the backend and frontend "compiles with the committed tsconfig" tests.

## Writing tests

Use `async`/`await` with supertest, not the `done` callback the existing tests use.
