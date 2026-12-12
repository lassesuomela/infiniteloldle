# Frontend

React 19 + Vite + TypeScript, react-bootstrap, Redux Toolkit store. **Existing code is not a style guide.** Follow this file, and check [Legacy → use instead](#legacy--use-instead) before you copy anything nearby, especially from the game components.

## Layout

- `src/views/`: route-level pages (routes are in `src/App.tsx`)
- `src/components/games/`: one component per game mode. Shared pieces are in `games/components/`, react-select styles in `games/styles/`
- `src/components/history.ts`: per-game guess history in localStorage
- `src/store/`: settings state (colorblind, blur, monochrome, rotate, hide resource) and typed hooks in `hooks.ts`
- `src/utils/`: user creation, stats saving, reroll, axios 429 interceptor, localStorage helpers

Adding or changing a game mode? See [../docs/agents/game-modes.md](../docs/agents/game-modes.md).

## API

- Build the base URL from `Config.url` (`src/configs/config.ts`). It reads `VITE_API_URL` and falls back to **production**. For local development, set `VITE_API_URL=http://localhost:8081/api` in `.env.local`.
- Authenticated calls send `Authorization: Bearer <token>`, where the token is in `localStorage` under `token`.
- Backend responses look like `{ status: "success" | "error", ... }`. Check `status` as well as the HTTP code.

## Static assets

nginx serves `public/{champions,items,old_items,splash_arts,abilities}`. Use webp for everything except the favicon. The folders aren't in git.

## Rules

- Use `useAppSelector` / `useAppDispatch` from `store/hooks.ts`.
- Add new settings as an RTK `createSlice` and persist them to localStorage like the existing settings.
- Tests: Vitest + Testing Library (jsdom). Settings slices and `utils/saveStats` already have tests. Put new ones next to the component as `*.test.tsx`.

The frontend uses `strict: true` with no `any`; the settings store is five `createSlice` slices (`store/*Slice.ts`) with typed `useAppSelector` / `useAppDispatch`. Import `describe/it/expect/vi` from `"vitest"` in tests (no `vitest/globals` types).

## Legacy → use instead

Don't add more of the left column. When you touch it, migrate it.

| Legacy | Use instead |
| ------ | ----------- |
| `useEffect(..., []) // eslint-disable-line react-hooks/exhaustive-deps` | Correct dependencies, or move the logic out of the effect |
| Game components of about 300 lines each, duplicating fetch, history and guess logic | Shared hooks and components in `components/games/components/` |
| Global `axios` + `Config.url` + inline `authorization: "Bearer " + localStorage.getItem("token")` in every call | One shared `axios.create` instance with `baseURL` and an auth request interceptor |
