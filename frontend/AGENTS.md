# Frontend

React 19 + Vite + TypeScript, react-bootstrap, Redux Toolkit store. **Existing code is not a style guide.** Follow this file, and check [Legacy → use instead](#legacy--use-instead) before you copy anything nearby, especially from the game components.

## Layout

- `src/views/`: route-level pages (routes are in `src/App.tsx`)
- `src/components/versus/`: the versus screens (`screens/`: `lobby/`, `game/`, plus Hub, GameOver, Notice and Chat), their socket hook and reducer (`connection/`), room rules and text (`logic/`), shared UI and mode rendering (`ui/`), and test fixtures (`testing/`) (see [Versus](#versus))
- `src/components/`: grouped by area in `layout/` (header, footer), `pages/` (About and Legal content), `settings/` and `stats/`. `CopyButton.tsx` is the one copy-to-clipboard button
- `src/components/games/`: one component per game mode, mostly configuration, plus `modes.tsx` (how each mode looks, shared with versus), `history.ts` (per-game guess history in localStorage) and react-select styles in `styles/`
- `src/components/games/components/`: shared game pieces (see [Guessing games](#guessing-games)). `core/` has hooks and API loaders, `ui/` generic components, `champion/` champion-specific ones
- `src/styles/`: global CSS. Fonts are in `src/fonts/`
- `src/store/`: settings state (colorblind, blur, monochrome, rotate, hide resource, hidden chat) and typed hooks in `hooks.ts`
- `src/utils/`: user creation, stats saving, reroll, the API client and its 429 interceptor, localStorage helpers

Adding or changing a game mode? See [../docs/agents/game-modes.md](../docs/agents/game-modes.md).

## Guessing games

Build a game from `components/games/components/` instead of copying another game:

- `ImageGuessGame`: a whole "guess from a picture" game from one config (see `SplashArtGame.tsx`).
- `useGuessGame`: the round itself (options, guesses, history, stats, win, Next, Reroll), for a game with its own layout (see `Game.tsx`).
- `useGuessImage`, `GuessImage`, `GuessForm`, `ResultTile`, `Victory`, `ClueBox`: the parts.
- `HowToPlay`: the text and the links to other modes under each solo game. Its clue numbers repeat `backend/configs/clues.ts`.
- `core/loaders.ts` and `selectPresets.tsx`: API calls and dropdown settings for champion and item games.
- `useNewPlayerHelp` and `champion/Tutorial.tsx`: the extra help half of the new players get in champion mode. The backend decides who (`player.newPlayerHelp`); `/?tutorial=1` opens the tutorial for anyone. The tutorial's example is fixed text that was checked against the real champion data, so check it again if you change it.

Define a game's config at module level: the hooks refetch when its functions change identity.

## Versus

`views/Versus.tsx` serves `/game/versus/:code?` and renders from the server's `room:state` snapshot. The protocol is `src/schemas/versus.ts`, which mirrors the backend's.

- Only `components/versus/connection/useVersusSocket.ts` opens the socket (websocket transport, at the origin of `Config.url`), and only for a room, a create or a join, so idle visitors hold no connection. Screens get a `send` function, and tests use `testing/fakeSocket.ts` and `testing/testSend.ts`.
- `versusReducer.ts` ignores a snapshot with a stale version. Don't keep a second copy of room state in a component. A `room:state` snapshot (`versusRoomUpdate`) may leave out `me.guesses`, `chat` with `hiddenChatters`, and `history` when this client already holds them, and `applyUpdate` keeps the old ones, so read them from `state.room`, never from the raw snapshot.
- The round picture is blurred on the server. The hook opens the sealed first stage (`assetCrypto.ts`, WebCrypto) once `round.asset` holds its key, and `round:stage` replaces it with sharper ones; `state.picture` is the sharpest, with the blur it already has. `Round.tsx` only adds the CSS blur (`extraBlur`, in `cqw` of `.vs-image__frame`) that smooths the clock's blur down to that stage. Don't render the picture while the game is paused or the connection is lost.
- Room modifiers (`monochrome`, `flipped`, `simpleResource`, `blur` in `settings`) are applied by the server, so the client only shows them: `LobbySettings.tsx` edits them for the host, `Round.tsx` skips the CSS smoothing blur and adds `vs-image__frame--blocky` (pixelated rendering) for `blur: "blocky"`. Versus passes `ignoreOwnSettings` to `GuessImage`, otherwise the player's own solo Rotate would turn a flipped picture upright again. `ChampionRows` gets it too, for Simplify resource. A room's top bar has the Modifications menu with only colorblind mode (`RoomTools`, `isOnlyColorBlind`).
- Dialogs and sheets use `Dialog` and `Overlay` from `components/versus/ui/ui.tsx` (focus trap, Escape, focus restore, and a Back-button handler through `ui/backGuard.ts`). Don't write a modal by hand: the Back button would leave the room instead of closing it.
- How a mode looks comes from `components/games/modes.tsx`, so a solo and a versus round stay alike.
- `styles/Versus.css` is scoped under `.versus` and first undoes the global element rules of `Game.css` and `Main.css`. Bootstrap's `.row` margins need resetting where a shared component brings them.

## API

- Call the API through the shared client in `src/utils/api.ts`, with paths relative to it (`api.get("/champions")`). Don't import `axios` elsewhere.
- The client's `baseURL` is `Config.url` (`src/configs/config.ts`). It reads `VITE_API_URL` and falls back to **production**. For local development, set `VITE_API_URL=http://localhost:8081/api` in `.env.local`.
- The client sends `Authorization: Bearer <token>` whenever `localStorage` has a `token`, also to public endpoints. A header passed with a call wins.
- Tests mock the client (`vi.mock` of `utils/api`), not `axios`.
- Backend responses look like `{ status: "success" | "error", ... }`. Check `status` as well as the HTTP code.
- API types are `z.infer` types of the zod schemas in `src/schemas/`, exported from `src/types/api.ts`. Change the schema, not the type. The frontend imports the schemas with `import type` only, so nothing is validated at runtime and zod stays out of the bundle. `requests.ts` mirrors `backend/schemas/`.
- Invalid request bodies get 400, which axios reports in `.catch`.

## Static assets

nginx serves `public/{champions,items,old_items,splash_arts,abilities}`. Use webp for everything except the favicon. The folders aren't in git.

## Rules

- Use `useAppSelector` / `useAppDispatch` from `store/hooks.ts`.
- A view describes itself with `PageMeta` (`components/layout/PageMeta.tsx`): title, description, canonical link and link preview. The `data-fallback` tags in `index.html` are removed when the app starts.
- A new public page also goes into `public/sitemap.xml` and its test, `src/sitemap.test.ts`.
- A page has one `h1`, and the headings below it skip no level. Set the size with Bootstrap's `.h3`, `.h4` and `.h5` classes.
- Reserve space for anything that loads late (pictures, rows, icons), so the page doesn't jump.
- Add new settings as an RTK `createSlice` and persist them to localStorage like the existing settings.
- Tests: Vitest + Testing Library (jsdom). Settings slices and `utils/saveStats` already have tests. Put new ones next to the component as `*.test.tsx`. For the real app against the real API, see E2E below.

The frontend uses `strict: true` with no `any`; the settings store is six `createSlice` slices (`store/*Slice.ts`) with typed `useAppSelector` / `useAppDispatch`. Import `describe/it/expect/vi` from `"vitest"` in tests (no `vitest/globals` types).

## E2E tests (Playwright)

- Files: `frontend/e2e/**/*.e2e.ts` (Chromium only). The game-mode specs (champion, splash, ability, item, reroll, and versus with `versusLobby`, `versusRounds`, `versusConnection` and `versusPhone`) are in `frontend/e2e/games/`, and a new game-mode spec goes there too. The other specs (harness, network, user, placeholders, playHelpers, review1, settingsNickname, settingsDeleteUser) are in `frontend/e2e/`. Shared helpers are in `e2e/support/`. `playwright.config.ts` matches only `*.e2e.ts`, so `npm test` (Vitest) never runs them. `npm run typecheck` also checks `e2e/tsconfig.json`.
- Run from the repo root: `scripts/agent/agent-stack.sh e2e [playwright args]`. It recreates the throwaway stack (MySQL, Redis, API on `127.0.0.1:8082`), then runs `npx playwright test` in `frontend/`. Recreating the stack each run avoids the API rate limit (429) on repeated runs. Running `npm run test:e2e` by hand needs the stack already up.
- Prerequisites: `npx playwright install chromium` once (downloads to `~/.cache/ms-playwright`). Local images must exist in `backend/images`, `backend/old_items` and `frontend/public`. A missing image fails the sprite or clue test for the target that was picked at random.
- Test-only env vars, all optional, not in any `.env.example`: `E2E_API_URL` (must be `127.0.0.1` or `localhost`), `E2E_WEB_PORT` (default `5174`), `E2E_API_PORT` (default `8082`, read by `agent-stack.sh`), `E2E_MYSQL_CONTAINER` (must start with `loldle-agent-`) and `E2E_MYSQL_PASSWORD`.
- Never runs against production. A network guard aborts requests to any host other than loopback and the CDN allow-list (Bootstrap, Google Fonts). A request to `infiniteloldle.com` fails the test.
- The versus specs play in one browser context per player, and read the round's answer from the agent stack's Redis (`e2e/support/versus.ts`). Import `test` from `e2e/support/versusRoom.ts`: it adds the `newGuest` fixture, and the file has the steps for lobbies, guesses and leaving. `e2e/support/versusFaults.ts` cuts a player's connection and restarts `loldle-agent-api`.
  - Leave every room at the end of a test. One address can have 4 open, and an abandoned lobby lives for 5 minutes. After a failure the fixtures leave for every player.
  - The page repeats events in a line for screen readers, so match on a role or with `exact: true`.
  - WSL's clock can step back a few seconds, over and over. Early in a round that refuses a guess with "The round hasn't started yet.", or brings the countdown back so `guess` hangs. Run the test again; don't retry guesses, which would hide a real bug.
- Each test creates its own user with the `player` fixture. Targets are read from the DB through `e2e/support/db.ts`, which runs only `SELECT` on a container whose name starts with `loldle-agent-`. Tests never assert which target is picked. They read the answer from the DB.
- Config: one worker, no retries, traces and screenshots kept on failure in `frontend/test-results/`.
- CI: the `e2e` job in `.github/workflows/ci.yml` runs the same agent stack, with `scripts/agent/agent-stack.sh placeholders` standing in for the game images. The suite checks that images load, not their artwork. A failed run uploads the `playwright-traces` artifact.
- `scripts/agent/agent-stack.sh placeholders` (no `--root`) writes grey placeholder `.webp` files into the real `backend/images`, `backend/old_items` and `frontend/public`. It only fills in missing files. Those files are gitignored, so delete them to get a "missing image" state back.

## Legacy → use instead

Don't add more of the left column. When you touch it, migrate it.

| Legacy                                                                  | Use instead                                                         |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `useEffect(..., []) // eslint-disable-line react-hooks/exhaustive-deps` | Correct dependencies, or move the logic out of the effect           |
| Fetch, history or guess logic inside a game component                   | `useGuessGame` / `ImageGuessGame` in `components/games/components/` |
| Changing element styles with `document.getElementById`                  | Derive the style from state while rendering, as `GuessImage` does   |
