# Backend

Express 5 + TypeScript in `strict` mode (compiled to CommonJS), Prisma/MySQL, Redis. The code is partly migrated from plain JS. **Existing code is not a style guide.** Follow this file, and check [Legacy → use instead](#legacy--use-instead) before you copy anything nearby.

Unit tests only (no DB needed): `npm test -- tests/unit`. Plain `npx jest tests/unit` exits 1 even when every test passes, because the Redis mock logs after the tests finish. For integration tests and test setup, see [../docs/agents/testing.md](../docs/agents/testing.md).

## Request flow

`app.ts` applies middleware in this order: `ipParser` → rate limit → cors/helmet/json/morgan → `waf` → `requestTracker`. Every route is mounted under `/api`.

- **Public routes** (mounted before `token`): `createUserRoutes`, `scoreboardRoutes`, `gameRoutes`, `statsRoutes`
- **Authenticated routes** (mounted after `token`): `userRoutes`, `guessRoutes`

`middleware/token.ts` only checks that a `Bearer <token>` header is present and puts it on `req.token`. `middleware/authUser.ts` then resolves the user for `req.token`, sets `req.user` and answers 401 `{ status: "error", message: "Token is invalid" }` for an unknown token. It is attached per route (`router.put("/user/champion", authUser, ...)`), not with `router.use`, because the routers also hold routes that stay unwired. Handlers behind it read the user with `getAuthUser(req)`. A failed lookup is not caught and ends in the error handler as 500.

Still unwired and resolving the user themselves (legacy): `CheckToken`, `ChangeNickname`, `ChangeCountry`, `DeleteUser` and `GetItemSprite` in `itemController.ts` and `oldItemController.ts`. They use raw SQL in `models/userModel.ts`, and `GET /api/user` must keep its response for the frontend.

## API docs

With `NODE_ENV` `dev` or `development`, Swagger UI is served at `/api-docs` and the OpenAPI document at `/api-docs/openapi.json`. Any other value serves neither.

- Every route needs an entry in `openapi/endpoints.ts`; `tests/unit/openapiDocument.test.ts` fails without one, or if its `auth` doesn't match the middleware the route is behind.
- Request bodies are generated from the zod schemas in `schemas/`. Response shapes are in `openapi/responses.ts`. They only describe the API, and `tests/openapiContract.test.ts` checks them against the real one, so update them when a handler's response changes.

## Layers

**Today** the controllers are fat: `championController.ts` is about 1,100 lines and `userController.ts` about 500. They mix HTTP handling, validation, game rules, Redis and DB access, and the guess and prestige flow is copied for every game mode.

**Target**: refactor step by step toward the layers below. New code follows this structure. When you change an existing handler, move the logic you touch into a service. Don't rewrite whole controllers unless you're asked to.

| Layer | Folder | Responsibility | Must not |
| ----- | ------ | -------------- | -------- |
| Routes | `routes/` | Map paths to controller functions and attach middleware | Contain logic |
| Controllers | `controllers/` | Validate `req` (zod), call one service, map the result or error to a response | Call Prisma or Redis, or contain game rules |
| Services | `services/` (new) | Game rules and use cases (guess, clue, reroll, prestige, stats), shared across game modes through a game-type parameter | Touch `req`/`res` |
| Repositories | `models/v2/` (Prisma) | Data access only | Contain business rules |

- Services take plain typed arguments and return plain data or throw typed errors. This means they can be unit tested by mocking the repositories, without supertest or a database.
- Guess comparison (match/partial/no match) is in `helpers/compare.ts`. Clue configuration is in `configs/clues.ts`.
- Adding or changing a game mode? See [../docs/agents/game-modes.md](../docs/agents/game-modes.md).

## Validation

Request bodies are validated with **zod** before the controller runs.

- Define one schema for each request's `body` in `schemas/` and attach it to the route with `validateBody(schema)` (`middleware/validateBody.ts`), after `authUser` where the route has it. It replaces `req.body` with the parsed value, or answers 400 `{ status: "error", message }` with the first issue.
- Controllers don't repeat presence, type or length checks that the schema makes. Trimming and truncation are schema transforms.
- Get the TypeScript types from the schemas with `z.infer<typeof schema>` instead of writing interfaces that duplicate them.
- No route reads `query` or `params` yet; the first one that does needs a matching middleware.

## Responses and errors

- The response body is always `{ status: "success", ... }` or `{ status: "error", message }`. The frontend reads `status`, so keep this shape.
- Use the correct HTTP status (400/401/404/500), not 200 with `status: "error"`.
- Services throw typed errors (e.g. `ValidationError`, `NotFoundError`). One error middleware maps them to a status and body. Express 5 forwards rejected promises from async handlers to the error handler (`onError` in `app.ts`, HTTP 500 `Internal server error`), so no wrapper is needed.

## Redis

- Access Redis through the `cache/cache.ts` singleton. Don't create new `ioredis` clients.
- Build keys with `helpers/redisKeys.ts`. Add new key builders there instead of writing key strings inline.
- Per-game guess counts live in Redis only until a correct guess. They're then saved to MySQL and the key is deleted.

## Game tracking

Record every guess with `models/v2/gameTracking.recordGuess(...)` using `gameTracking.GameTypes`. A daily job in `app.ts` marks abandoned rounds.

## Images

Sprites are read from disk and returned as base64 (cropped/processed with `sharp`) from `images/champions/{splash,abilities}` and `old_items/`. `npm run build` copies them into `dist/`. They're not in git; see [../docs/agents/database.md](../docs/agents/database.md#data-population) for how to populate them.

## Environment

`DB_HOST`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE` are for the legacy mysql2 pool. `DATABASE_URL` is for Prisma. The rest are `REDIS_HOST`, `REDIS_PORT`, `NODE_ENV` (`dev`/`test` disables the WAF; `test` disables request tracking) and `DOCKER_APP_PORT` (default 8081). `SENTRY_DSN` is optional; when unset, Sentry is disabled. `instrument.ts` initializes Sentry and is the first import in `app.ts`. `LOG_LEVEL` (optional: `trace|debug|info|warn|error|fatal|silent`, case-insensitive) overrides the log level. Unset or invalid, it defaults to `debug` for `NODE_ENV` `dev`/`development`, `silent` for `test` and `info` otherwise. Never hard-code secrets or DSNs.

## Logging

Use `logger` from `configs/logger.ts` (pino, JSON lines on stdout; pretty-printed via pino-pretty when `NODE_ENV` is `dev`/`development`), not `console`.

- Log errors as `logger.error({ err }, "what failed")`. The `err` key keeps the message and stack.
- Put context in fields (`{ key }`, `{ userId }`), not in the message string.
- Never log `req.token`, the `Authorization` header or a whole user row. Use `userId`. Redaction of `token` and `authorization` is only a safety net.
- The guess handlers log each evaluated guess with the correct answer at `debug`. That level is off by default in production, and Sentry only receives `info` and above from pino.
- The logger reads `process.env` when `configs/logger.ts` is first imported. An entry point that imports it before `instrument.ts` (which loads `.env`) misses `LOG_LEVEL` from `.env`.
- `cron/scripts/*.js` still use `console`.

## Legacy → use instead

Don't add more of the left column. When you touch it, migrate it.

| Legacy | Use instead |
| ------ | ----------- |
| Fat controllers mixing HTTP, validation, game rules, Redis and DB | The [layers](#layers) above |
| Guess, prestige and clue flow copied for each game mode | One shared game service parameterized by game type |
| Handlers that look up the user from `req.token` themselves (the unwired ones listed in [Request flow](#request-flow)) | Add `authUser` to the route and read the user with `getAuthUser(req)` |
| Manual checks such as `if (!guess) return res.json(...)` | zod schemas (see [Validation](#validation)) |
| `try/catch` + `res.json` error in every handler | Typed errors + one error middleware (see [Responses and errors](#responses-and-errors)) |
| `models/*Model.ts`: raw SQL through the `mysql2` pool (`configs/db.ts`) with callbacks | `models/v2/*.ts` (Prisma, `async`/`await`) |
| Multi-statement SQL strings (`multipleStatements: true`, e.g. `statsModel.getAll`) | Separate Prisma queries, run with `Promise.all` if needed |
| `dotenv` (`import "dotenv/config"`) + `process.env[...]` read across many files | One typed config module, validated with zod at startup |
| In-process `node-cache` (`middleware/cache.ts`) | Redis via `cache/cache.ts` |
| `console.log` / `console.error` | `logger` from `configs/logger.ts` (see [Logging](#logging)) |
| Plain JS cron scripts (`cron/scripts/*.js`) | Keep using them; convert to TypeScript when rewriting |

Every body field that reaches a legacy model must be type-checked by a schema: `mysql2` expands an object placeholder into a `col = val` list, so an object `nickname` could set other columns.

Database, migration and data-import legacy is covered in [../docs/agents/database.md](../docs/agents/database.md).

Dependencies:
- `mysql2` and `node-cache` go away together with the legacy models and in-memory cache.
- `helmet` 5 is a major version behind (upgrading changes response headers).

Don't build new code on any of these.

The backend uses ES `import`/`export`, one shared Prisma client (`models/v2/prismaClient.ts`) and `strict: true` with no `any`. Keep it that way. `tsconfig.json` type-checks the tests too, so `npm run typecheck` covers them; `npm run build` uses `tsconfig.build.json`, which leaves `tests/` out. `req.token` is `string | undefined`, so narrow it before use (`types/express.d.ts`). In handlers behind `authUser`, use `getAuthUser(req)` for the user; `req.token` is still used for the `/user:<token>` cache key.
