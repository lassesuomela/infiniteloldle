# Backend

Express 5 + TypeScript in `strict` mode (compiled to CommonJS), Prisma/MySQL, Redis. The code is partly migrated from plain JS. **Existing code is not a style guide.** Follow this file, and check [Legacy → use instead](#legacy--use-instead) before you copy anything nearby.

Unit tests only (no DB needed): `npm test -- tests/unit`. Plain `npx jest tests/unit` exits 1 even when every test passes, because the Redis mock logs after the tests finish. For integration tests and test setup, see [../docs/agents/testing.md](../docs/agents/testing.md).

## Request flow

`app.ts` applies middleware in this order: `ipParser` → rate limit → cors/helmet/json/morgan → `waf` → `requestTracker`. Every route is mounted under `/api`.

- **Public routes** (mounted before `token`): `createUserRoutes`, `scoreboardRoutes`, `gameRoutes`, `statsRoutes`
- **Authenticated routes** (mounted after `token`): `userRoutes`, `guessRoutes`

`middleware/token.ts` only checks that a `Bearer <token>` header is present and puts it on `req.token`. `middleware/authUser.ts` then resolves the user for `req.token`, sets `req.user` and answers 401 `{ status: "error", message: "Token is invalid" }` for an unknown token. It is attached per route (`router.put("/user/champion", authUser, ...)`), not with `router.use`, because the routers also hold routes that stay unwired. Handlers behind it read the user with `getAuthUser(req)`. A failed lookup is not caught and ends in the error handler as 500.

`GET /api/user`, `PUT /api/user/nickname`, `PUT /api/user/country`, `DELETE /api/user`, `GET /api/item` and `GET /api/oldItem` are deliberately not behind `authUser`: an unknown token gets a 200 `status: "error"` body there (500 for `GET /api/user`), which the frontend relies on.

## API docs

With `NODE_ENV` `dev` or `development`, Swagger UI is served at `/api-docs` and the OpenAPI document at `/api-docs/openapi.json`. Any other value serves neither.

- Every route needs an entry in `openapi/endpoints.ts`; `tests/unit/openapiDocument.test.ts` fails without one, or if its `auth` doesn't match the middleware the route is behind.
- Request bodies are generated from the zod schemas in `schemas/`. Response shapes are in `openapi/responses.ts`. They only describe the API, and `tests/openapiContract.test.ts` checks them against the real one, so update them when a handler's response changes.

## Layers

New code follows these layers.

| Layer | Folder | Responsibility | Must not |
| ----- | ------ | -------------- | -------- |
| Routes | `routes/` | Map paths to controller functions and attach middleware | Contain logic |
| Controllers | `controllers/` | Validate `req` (zod), call one service, map the result or error to a response | Call Prisma or Redis, or contain game rules |
| Services | `services/`       | Game rules and use cases (guess, clue, reroll, prestige, stats), shared across game modes | Touch `req`/`res` |
| Repositories | `models/v2/` (Prisma) | Data access only | Contain business rules |

- Services take plain typed arguments and return plain data or throw typed errors (`services/errors.ts`), so they're unit tested by mocking the repositories.
- Guessing and rerolling are shared by all modes: `services/guess.ts` and `services/reroll.ts` take a `GameMode` / `Progress` from `services/modes/`. Extend those rather than writing a per-mode flow.
- Anything that ends or counts towards a solo round runs in `userV2.withLockedUser()`, which locks the player's row, and first checks that `progress.currentTarget` is still the target the request read: parallel requests all read the same one. Pass its `db` to every query inside. A query without it runs on another connection, which can deadlock with the lock.
- In-process response caching goes through `remember()` in `services/responseCache.ts`; controllers set the `X-CACHE` headers with `controllers/cacheHeaders.ts`.
- Guess comparison (match/partial/no match) is in `helpers/compare.ts`. Clue configuration is in `configs/clues.ts`.
- Adding or changing a game mode? See [../docs/agents/game-modes.md](../docs/agents/game-modes.md).

## Versus (socket.io)

Real-time rooms served on `/socket.io` by `sockets/versus.ts`, attached in `server.ts`. `frontend/nginx.conf` proxies that path, and the client connects with the websocket transport only.

- `sockets/` plays the controller's part: authenticate in `io.use`, rate limit, validate with `schemas/versus.ts`, call the engine, ack `{ ok: true, ... }` or `{ ok: false, error: <code> }`. The event and payload types are in `types/versus.ts`.
- `services/versus/`: `engine.ts` owns the rooms, timers and publishing. The rules (`lobby`, `game`, `presence`, `chat`, `machine`) are synchronous functions over a plain `Room`. Don't `await` between reading and writing a room.
- Rooms live in memory, so only one API instance can run. Redis (`VersusKeys`) holds a snapshot for restarts, rewritten on state changes but not on wrong guesses. On SIGTERM or SIGINT `suspend()` pauses every game and saves it as it is; after a crash a game continues from its last snapshot instead. A restored round stays paused until its picture is made again (`restoredRound` in `engine.ts`), so a pause with an empty `waitingFor` means players are waiting for the server. Bump `FORMAT` in `snapshot.ts` when `Room` changes shape.
- Addresses come from `x-real-ip` and are grouped by `sockets/address.ts` (IPv6 by /56, as the REST limiter does). One address may have 32 connections and 4 live rooms (`RULES.maxRoomsPerIp`); the room count is in memory, so rooms restored after a restart don't count. A room in `lobby` or `game_end` with no player action for 10 min (`RULES.idleMs`) is closed with `room:removed { reason: "closed" }`.
- The handshake refuses a token that isn't `randomBytes(46)` in base64 before it queries, and every incoming packet goes through a per-user limiter. Only the websocket transport is accepted, and `SOCKET_LIMITS.maxConnections` caps the server. `sockets/rateLimit.ts` keeps at most 10 000 keys, evicting the least recently used.
- Clients render from `room:state`, built per player by `createViewer` in `view.ts`. Anything that can reveal the answer has to be filtered there. The engine remembers what each client holds (`ViewPrints`): `publish` sends nothing to a player whose prints are unchanged, so a commit that changes nothing a client shows (a picture stage coming due, a player loading the round) costs nothing, and it leaves out of the snapshot the pieces the client already has, which are `me.guesses`, `chat` with `hiddenChatters`, and `history` (`VersusRoomUpdate`). The client keeps what a snapshot leaves out (`applyUpdate` in `versusReducer.ts`; the tests and the load test have a copy in `tests/helpers/versusClient.ts`). A new field must go into `room` or into one of those pieces, or it is never sent again once a client holds the room. A player who joins again, and any client a minute after its last whole snapshot (`RULES.resyncMs`), is sent the whole room, so a missing piece can't last. The end screen is drawn from `finalStandings` and `history`, which are frozen when the game ends; `players` is who is in the room now.
- Round pictures (`services/versus/assets.ts`, `reveal.ts`): a picture is cropped at random and rendered in 24 stages with an even fall in blur (`stageBlur`, a share of the width) down to sharp at 75 % of the limit. `round:asset` carries only stage 0, AES-GCM sealed; its key is in `room:state` (`round.asset`) from `startsAt`. From then on `round:stage` sends each stage one step before it is due (pauses excluded), with its blur, so the client can blur smoothly down to it; a solver, and everyone at `round_end`, gets the sharp one. Never send a stage, key or id further ahead than that. The next round is loaded and its picture made while the result screen shows (`prepareUpcoming` in `engine.ts`); it stays in the engine's runtime, out of `Room`, so nothing about it reaches a client or Redis early. All rendering goes through `renderQueue.ts`, where a picture players are waiting for comes before one made early. `pictureCache.ts` shares rendered pictures between rooms (256 MB in memory, for 6 h), keyed by the picture's name and modifiers (`pictureKey`): a new modifier that changes the pixels must be in that key. With `PICTURE_CACHE_DIR` set, `pictures.ts` also keeps them on disk (`pictureStore.ts`), and `pictureFiller.ts` makes every picture with every mix of modifiers ahead while no game needs the renderer, so another picture modifier doubles the disk space and the time that takes. Every night at `PICTURE_REFRESH_HOUR` the oldest seventh is replaced. Bump `FORMAT` in `pictureStore.ts` when rendering changes, or players keep getting the old pictures. Each round gets its own id and key from `reissue()`; the stage buffers are shared, so never write to them. `RoundAsset.name` names the answer, so never send or log it above `debug`.
- Room modifiers (`monochrome`, `flipped`, `simpleResource`, `blur: "smooth" | "blocky"` in `VersusSettings`) are set by the host in the lobby and applied on the server. `prepareAsset(asset, modifiers)` greys and rotates the cropped picture before every stage is made, and a blocky stage is the picture scaled to a few cells across and back up with nearest-neighbour (lossless WebP). `evaluate(guess, { simpleResource })` makes the champion feedback say `Mana` or `Manaless` (the comparison still uses the real resource, as solo does). During a round a client never receives an unmodified picture, so don't add a client-side switch for these. The answer's `image` (the file name in the client's `splash_arts` or `abilities` folder) is only in `history` and in a solver's `me.answer`, so the result screen can show the real picture once the round is over.
- `GET /api/stats/versus` is public, so it carries totals only: no room codes, nicknames or addresses. `services/versus/stats.ts` keeps the peaks and hourly history in `VersusKeys.stats`. A number that can go up needs a `sample()` call in `sockets/versus.ts`, or a peak between two 10 s samples is lost. `refused` counts `SERVER_FULL` answers.
- Versus guesses are not recorded with `gameTracking`: a solo `GameTypes` value would mark the player's solo round as solved.

## Validation

Request bodies are validated with **zod** before the controller runs.

- Define one schema for each request's `body` in `schemas/` and attach it to the route with `validateBody(schema)` (`middleware/validateBody.ts`), after `authUser` where the route has it. It replaces `req.body` with the parsed value, or answers 400 `{ status: "error", message }` with the first issue.
- Controllers don't repeat presence, type or length checks that the schema makes. Trimming and truncation are schema transforms.
- Get the TypeScript types from the schemas with `z.infer<typeof schema>` instead of writing interfaces that duplicate them.
- No route reads `query` or `params` yet; the first one that does needs a matching middleware.

## Responses and errors

- The response body is always `{ status: "success", ... }` or `{ status: "error", message }`. The frontend reads `status`, so keep this shape.
- Use the correct HTTP status (400/401/404/500), not 200 with `status: "error"`.
- Services throw `GameError` (an expected outcome the frontend reads from a 200 body; keep existing ones as they are) or `NotFoundError` (404). `middleware/errorHandler.ts` maps them, and turns anything else into a logged 500 `Internal server error`. Express 5 forwards rejected promises from async handlers, so controllers need no `try/catch`.

## Redis

- Access Redis through the `cache/cache.ts` singleton. Don't create new `ioredis` clients.
- Build keys with `helpers/redisKeys.ts`. Add new key builders there instead of writing key strings inline.
- Per-game guess counts live in Redis only until a correct guess. They're then saved to MySQL and the key is deleted.

## Game tracking

Record every guess with `models/v2/gameTracking.recordGuess(...)` using `gameTracking.GameTypes`. It needs the transaction from `withLockedUser()`. A daily job in `app.ts` marks abandoned rounds.

## New player help

Half of the accounts made since `NEW_PLAYER_HELP_SINCE` get a tutorial and earlier champion clues until their first solve in any mode, to find out if that keeps them playing. `services/players/newPlayer.ts` decides who (even user ids), `GET /user` sends their clue limits as `player.newPlayerHelp`, and `getClue` enforces the same limits.

The other half must see the game without the help, or the test measures nothing. Don't change what only one half sees, or the start date, while it runs.

## Images

Sprites are read from disk and returned as base64 (cropped/processed with `sharp`) from `images/champions/{splash,abilities}`, `old_items/` and `items/`. `items/` holds copies of `frontend/public/items/`, read by `GET /api/item` and versus. A response before the round is solved must never hold an id, key or file name of the answer, only the picture (`tests/unit/roundPictures.test.ts`). `npm run build` copies the folders into `dist/`. They're not in git; see [../docs/agents/database.md](../docs/agents/database.md#data-population) for how to populate them.

## Environment

`DATABASE_URL` is for Prisma (`DB_PASSWORD` and `DB_DATABASE` are only read by docker compose). The rest are `REDIS_HOST`, `REDIS_PORT`, `NODE_ENV` (`dev`/`test` disables the WAF; `test` disables request tracking) and `DOCKER_APP_PORT` (default 8081). `PICTURE_CACHE_DIR` and `PICTURE_REFRESH_HOUR` (default 3, UTC in Docker) are optional; without the folder, versus pictures stay in memory and none are made ahead. `NEW_PLAYER_HELP_SINCE` (`YYYY-MM-DD`, optional) starts the [new player test](#new-player-help); when unset, nobody gets the help. `SENTRY_DSN` is optional; when unset, Sentry is disabled. `instrument.ts` initializes Sentry and is the first import in `app.ts`. `LOG_LEVEL` (optional: `trace|debug|info|warn|error|fatal|silent`, case-insensitive) overrides the log level. Unset or invalid, it defaults to `debug` for `NODE_ENV` `dev`/`development`, `silent` for `test` and `info` otherwise. Never hard-code secrets or DSNs.

## Logging

Use `logger` from `configs/logger.ts` (pino, JSON lines on stdout; pretty-printed via pino-pretty when `NODE_ENV` is `dev`/`development`), not `console`.

- Log errors as `logger.error({ err }, "what failed")`. The `err` key keeps the message and stack.
- Put context in fields (`{ key }`, `{ userId }`), not in the message string.
- Never log `req.token`, the `Authorization` header or a whole user row. Use `userId`. Redaction of `token` and `authorization` is only a safety net.
- `services/guess.ts` logs each evaluated guess with the correct answer at `debug`. That level is off by default in production, and Sentry only receives `info` and above from pino.
- The logger reads `process.env` when `configs/logger.ts` is first imported. An entry point that imports it before `instrument.ts` (which loads `.env`) misses `LOG_LEVEL` from `.env`.

## Legacy → use instead

Don't add more of the left column. When you touch it, migrate it.

| Legacy | Use instead |
| ------ | ----------- |
| `dotenv` (`import "dotenv/config"`) + `process.env[...]` read across many files | One typed config module, validated with zod at startup |
| In-process `node-cache` (`middleware/cache.ts`, used through `services/responseCache.ts`) | Redis via `cache/cache.ts` |
| `console.log` / `console.error` | `logger` from `configs/logger.ts` (see [Logging](#logging)) |

Database, migration and data-import legacy is covered in [../docs/agents/database.md](../docs/agents/database.md).

Dependencies:
- `node-cache` goes away together with the in-memory cache.
- `helmet` 5 is a major version behind (upgrading changes response headers).

Don't build new code on any of these.

The backend uses ES `import`/`export`, one shared Prisma client (`models/v2/prismaClient.ts`) and `strict: true` with no `any`. Keep it that way. `tsconfig.json` type-checks the tests too, so `npm run typecheck` covers them; `npm run build` uses `tsconfig.build.json`, which leaves `tests/` out. `req.token` is `string | undefined` (`types/express.d.ts`). Behind the `token` middleware alone, use `getToken(req)`. In handlers behind `authUser`, use `getAuthUser(req)` for the user; the `/user:<token>` cache key comes from `playerCacheKey()`.
