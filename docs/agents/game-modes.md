# Game modes

Current modes: `champion`, `splash`, `ability`, `item`, `oldItem`. Each one is wired through the files below. Use this as a checklist when you add a mode or change one across the stack. Use an existing mode (e.g. `ability`) as a reference for *where* things go, but follow `backend/AGENTS.md` and `frontend/AGENTS.md` for *how* to write them.

## Backend

| What | Where |
| ---- | ----- |
| Target table, per-user solved table (`UserSolved*`) and `users.current*Id` column | `prisma/schema.prisma` (then see [database.md](database.md)) |
| Data access | `models/v2/<mode>.ts`, plus the solved-ID helpers in `models/v2/user.ts` |
| Guess and sprite endpoints (`POST`/`GET /api/<mode>`), clue endpoints | `routes/guessRoutes.ts` |
| Public list endpoint (e.g. `GET /api/items`) | `routes/gameRoutes.ts` |
| Reroll endpoint (`PUT /api/user/<mode>`) | `routes/userRoutes.ts` → `controllers/rerollController.ts` |
| Initial target when a user is created | `services/players/createPlayer.ts` |
| Guess, prestige and clue logic | A `GameMode` in `services/modes/` and its `Progress` in `services/modes/progress.ts`; clues in `services/clues/` |
| Versus mode | `loadTarget` on the `GameMode` (answer, round image, evaluation); add the mode to `VERSUS_MODES` (`types/versus.ts`), `services/versus/content.ts` and the default settings in `services/versus/room.ts`. The round image is the raw source picture from `readImage()` (`services/images.ts`), never an id or file name that names the answer; `services/versus/assets.ts` crops, applies the room's modifiers (monochrome, flipped, blocky or smooth blur), blurs and seals it, and `pictureCache.ts` shares the result between rooms. A mode's `evaluate(guess, rules)` may read the room's `GuessRules` (only champion uses `simpleResource`) |
| Guess-count Redis key | `helpers/redisKeys.ts` |
| Game type for round and guess tracking | `GameTypes` in `models/v2/gameTracking.ts` |
| Images on disk | `images/…`, `items/` or `old_items/` (see the Images section in `backend/AGENTS.md`) |
| Tests | `tests/<mode>GameGuessCorrect.test.ts`, `tests/unit/` |

## Frontend

| What | Where |
| ---- | ----- |
| Page and route | `src/views/<Mode>.tsx`, `src/App.tsx` |
| Navigation link | `src/components/layout/Header.tsx` |
| How-to-play text, and links from the other modes | `src/components/games/components/ui/HowToPlay.tsx` |
| Sitemap | `public/sitemap.xml`, `src/sitemap.test.ts` |
| Game component | `src/components/games/<Mode>Game.tsx`: a config for `ImageGuessGame`, or `useGuessGame` with its own layout (see "Guessing games" in `frontend/AGENTS.md`). Add the mode to `games/games.test.tsx` |
| Guess history | `src/components/games/history.ts` |
| Reroll type | `src/utils/reroll.ts` (`RerollType`) |
| Settings reroll button | `src/components/settings/Settings.tsx`: the mode's `ChangeGuess*` handler must call `Reroll("<mode>")` and then clear that mode's guess history from `history.ts`. Without the clear, stale entries stay in localStorage after the reroll. |
| Images served by nginx | `public/<folder>/` |
| How the mode looks, in solo and versus | `src/components/games/modes.tsx` |
| Versus | `versusMode` in `src/schemas/versus.ts`, then in `src/components/versus/`: names and description in `logic/messages.ts`, picker, guess rows and answer image in `ui/modes.tsx`, `MODES` in `screens/lobby/LobbySettings.tsx` |
