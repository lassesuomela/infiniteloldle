# Readme

![NodeJS](https://img.shields.io/badge/node.js-6DA55F?style=for-the-badge&logo=node.js&logoColor=white)
![Express.js](https://img.shields.io/badge/express.js-%23404d59.svg?style=for-the-badge&logo=express&logoColor=%2361DAFB)
![React](https://img.shields.io/badge/react-%2320232a.svg?style=for-the-badge&logo=react&logoColor=%2361DAFB)
![Bootstrap](https://img.shields.io/badge/bootstrap-%23563D7C.svg?style=for-the-badge&logo=bootstrap&logoColor=white)
![Nginx](https://img.shields.io/badge/nginx-%23009639.svg?style=for-the-badge&logo=nginx&logoColor=white)
![Docker](https://img.shields.io/badge/docker-%230db7ed.svg?style=for-the-badge&logo=docker&logoColor=white)
![Jest](https://img.shields.io/badge/-jest-%23C21325?style=for-the-badge&logo=jest&logoColor=white)
![Python](https://img.shields.io/badge/python-3670A0?style=for-the-badge&logo=python&logoColor=ffdd54)

[![Build](https://github.com/lassesuomela/infiniteloldle/actions/workflows/node.js.yml/badge.svg)](https://github.com/lassesuomela/infiniteloldle/actions/workflows/node.js.yml)
![Demo website](https://img.shields.io/website?down_message=Offline&label=Demo&up_message=Online&url=https%3A%2F%2Finfiniteloldle.com)

---

[Wordle](https://www.nytimes.com/games/wordle/index.html) like site where users can guess League of Legends champions endlessly. Inspiration taken greatly from another worlde clone that focuses on LoL [loldle.net](https://loldle.net).

Frontend is made with React, TypeScript, Vite, Redux Toolkit and Bootstrap 5 (react-bootstrap). Backend is made with Node.js, Express 5 and TypeScript, using MySQL (through Prisma) and Redis. Nginx serves the frontend build and static images, and acts as a reverse proxy for the backend at `/api` and for the versus websocket at `/socket.io/`.

Everything is packaged into Docker containers managed by `backend/docker-compose.yml`. GitHub Actions runs the same checks on every PR and on `main`: lint and formatting, frontend typecheck and Docker image build, backend tests and typecheck inside Docker, and the Playwright e2e suite against a throwaway stack with placeholder images. Pushes to `main` deploy the tested commit to a VPS only after all four jobs pass.

Champion, skin and ability data and images come from DDragon and other Riot data through the scripts in `backend/cron/scripts`. The Python scripts in `populateDBScripts` are the original, deprecated implementation.

## Demo

Demo of this repository will be available at [https://www.infiniteloldle.com](https://www.infiniteloldle.com).

---

## Requirements

- Node.js 24
- Docker + Docker Compose (the easiest way to get MySQL and Redis)

## Linting and formatting

Run once after cloning. The root install also adds the git hooks. Linting is type-aware, so both packages must be installed and the Prisma client generated:

```sh
npm ci
(cd backend && npm ci && npm run db:gen)
(cd frontend && npm ci)
```

The pre-commit hook formats staged files with Prettier and lints them with [oxlint](https://oxc.rs/docs/guide/usage/linter). CI checks the whole repo.

| Command                | Description                     |
| ---------------------- | ------------------------------- |
| `npm run lint`         | Lint (warnings fail)            |
| `npm run lint:fix`     | Apply automatic lint fixes      |
| `npm run format`       | Format everything               |
| `npm run format:check` | Check formatting, change nothing |

## How to run backend

```sh
cd backend
npm ci
```

Create `backend/.env`:

```sh
DB_PASSWORD=root   # used by docker compose to create the database
DB_DATABASE=loldle   # used by docker compose to create the database
DATABASE_URL=mysql://root:root@localhost:3306/loldle   # used by the API (Prisma)
REDIS_HOST=localhost
REDIS_PORT=6379
NODE_ENV=dev   # dev disables the WAF; use production in prod
SENTRY_DSN=   # optional; Sentry is disabled when empty
SOCKET_CORS_ORIGIN=   # optional, local development only: frontend origin allowed to open the versus socket
LOG_LEVEL=   # optional: trace|debug|info|warn|error|fatal|silent; default debug in dev, silent in test, info otherwise
```

Start MySQL and Redis, for example with only those services from the compose file. The MySQL image is seeded from `mysql-docker/db.sql`:

```sh
docker-compose up -d loldle-mysql loldle-redis
```

Then:

```sh
npm run db:gen   # generate the Prisma client into generated/prisma
npm run dev      # tsx watch, http://localhost:8081
```

For production-style runs, use `npm run build && npm start` (runs `dist/server.js`).

With `NODE_ENV=dev`, Swagger UI for the whole API is at http://localhost:8081/api-docs (raw OpenAPI document at `/api-docs/openapi.json`). It isn't served in production.

| Script              | Purpose                                     |
| ------------------- | ------------------------------------------- |
| `npm run dev`       | Run with reload on change                   |
| `npm run build`     | Compile to `dist/` and copy images and the Prisma client |
| `npm start`         | Run the compiled build                      |
| `npm test`          | Jest tests (integration tests need MySQL)   |
| `npm run typecheck` | `tsc --noEmit`                              |
| `npm run db:gen`    | Generate the Prisma client                  |
| `npm run db:migrate`| Create and apply a Prisma migration         |
| `npm run db:push`   | Push the schema without creating a migration |

---

## Images

All images should be webp (except the favicon). Image folders aren't fully committed, so a fresh clone needs them populated.

Use the scripts in `backend/cron/scripts`. They fetch new champions, skins, abilities and items from Riot's data, save them to the database through Prisma, and write the images as webp to `backend/images/`, `backend/items/` and `frontend/public/`. Run them from `backend/` with `DATABASE_URL` set:

```sh
cd backend
npm run db:gen
npx tsx cron/scripts/saveNewChampions.ts
npx tsx cron/scripts/saveNewSkins.ts
npx tsx cron/scripts/saveNewAbilities.ts
npx tsx cron/scripts/saveNewItems.ts
npx tsx cron/scripts/checkData.ts   # read-only: lists what is still missing
```

In production, `backend/cron.sh` runs the four imports and then rebuilds the containers. The scripts don't handle old items. Sources and flow: [docs/agents/data-import.md](docs/agents/data-import.md).

`populateDBScripts/` (Python) is the original, **deprecated** implementation. Don't use or extend it.

Frontend (served by nginx):

    frontend/public/
    ├── champions    # champion icons, e.g. Aatrox.webp
    ├── items        # item icons, e.g. 1001.webp
    ├── old_items    # old item icons, e.g. Abyssal_Scepter.webp
    ├── abilities    # ability icons
    └── splash_arts  # splash arts, e.g. Aatrox_0.webp (0 = skin id)

Backend (read from disk and returned as base64 sprites):

    backend/
    ├── images/champions/splash
    ├── images/champions/abilities
    └── old_items

## How to run frontend

```sh
cd frontend
npm ci
echo "VITE_API_URL=http://localhost:8081/api" > .env.local   # otherwise the production API is used
npm run dev   # Vite dev server
```

Other scripts: `npm run build` (outputs to `build/`), `npm run preview`, `npm test` (Vitest), `npm run typecheck`, `npm run test:e2e` (Playwright; needs the agent stack running, so use `scripts/agent/agent-stack.sh e2e` from the repo root. See [frontend/AGENTS.md](frontend/AGENTS.md#e2e-tests-playwright)).

API config is in `frontend/src/configs/config.ts`.

---

## Redis keys

Generated in `backend/helpers/redisKeys.ts`:

- `userId:${userId}:{champion|splash|item|oldItem|ability}:guessCount`
- `versus:room:${code}`: snapshot of a versus room, 30 minute TTL
- `versus:rooms`: codes of the stored versus rooms
- `versus:stats`: versus peaks and 7 days of hourly history for the statistics page, 1 year TTL

---

## Tests

```sh
cd backend
npm test
```

Unit tests (`tests/unit`) run without a database. Integration tests (`tests/*.test.ts`) need MySQL; Redis is mocked. To run them the way CI does:

```sh
docker compose -f docker-compose.test.yml up --build -d --wait
docker exec loldle-api npm test
```

## Database changes

1. Edit `backend/prisma/schema.prisma`.
2. Run `npm run db:migrate` and commit the generated migration.
3. Update `backend/mysql-docker/db.sql`. CI builds its test database from this file, so the tests fail if it's out of date.

> **Note:** Step 3 is a workaround, not best practice. Keeping a hand-maintained schema dump in sync with Prisma migrations is error-prone, and the two can silently drift apart. In the future, CI and new environments should build the database by applying the migrations (`npx prisma migrate deploy`) to an empty database, with seed data defined separately (for example a Prisma seed script). Then `db.sql` can be removed.

The hand-written SQL in `backend/migrations/` is legacy. Use Prisma migrations for new changes.

## Code coverage

![Code coverage](screenshots/backend/coverage.png)

---

## Screenshots below from the site

### Guess champion game

![Couple guesses](screenshots/frontend/guess_wrong.png)

### Guessed correclty

![Guessed correclty](screenshots/frontend/guess_victory.png)

### Guess champion based on splash art

![Guess champion based on splash art](screenshots/frontend/splash_game.png)

### Correct champion guess on splash art game

![Correct champion guess on splash art game](screenshots/frontend/guess_splash_victory.png)

### Item guessing game

![Item guessing game](screenshots/frontend/guess_item.png)

### Item guessing game modified

![Item guessing game](screenshots/frontend/guess_item_mod.png)

### Items guessing game correct answer

![Items guessing game correct answer](screenshots/frontend/guess_item_victory.png)

### Legacy item game victory

![Legacy item game](screenshots/frontend/legacy_game_victory.png)

### Leaderboard page

![Leaderboard page](screenshots/frontend/scoreboard.png)

### About page

![About page](screenshots/frontend/about_1.png)

### Rest of the about page

![Rest of the about page](screenshots/frontend/about_2.png)

### Legal page

![Legal page](screenshots/frontend/legal.png)

### My stats

![My stats 1](screenshots/frontend/my_stats_1.png)
![My stats 2](screenshots/frontend/my_stats_2.png)

### Global stats

![Global stats 1](screenshots/frontend/stats_1.png)
![Global stats 2](screenshots/frontend/stats_2.png)
![Global stats 3](screenshots/frontend/stats_3.png)
![Global stats 4](screenshots/frontend/stats_4.png)

### Modifications

![Modifications](screenshots/frontend/modifications.png)

### Settings menu

![Settings menu](screenshots/frontend/settings.png)

# Legal disclaimer

Infiniteloldle.com isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.

Infiniteloldle.com was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.
