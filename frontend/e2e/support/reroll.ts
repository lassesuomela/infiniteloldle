import type { APIResponse, Page, Route } from "@playwright/test";
import type { GuessPath } from "./play";
import { resolveE2EEnv } from "./env";
import { currentItemTargetName } from "./itemTargets";
import { currentTargetName } from "./targets";

export type GameMode = "champion" | "splash" | "ability" | "item" | "oldItem";

export type GameInfo = {
  route: string;
  heading: string;
  guessPath: GuessPath;
  listPath: "/champions" | "/items" | "/oldItems";
  rowSelector: string;
  historyKey: string;
  inGameRerollAfter: number;
  settingsButton: string;
};

const GAMES: Record<GameMode, GameInfo> = {
  champion: {
    route: "/",
    heading: "Start guessing your champion",
    guessPath: "/guess",
    listPath: "/champions",
    rowSelector: "#champions .champion-container",
    historyKey: "championGuessHistory",
    inGameRerollAfter: 15,
    settingsButton: "Champion",
  },
  splash: {
    route: "/game/splash",
    heading: "Whose splash art is this?",
    guessPath: "/splash",
    listPath: "/champions",
    rowSelector: "#championsImgs img.championData",
    historyKey: "skinGuessHistory",
    inGameRerollAfter: 15,
    settingsButton: "Splash art",
  },
  ability: {
    route: "/game/ability",
    heading: "Whose ability is this?",
    guessPath: "/ability",
    listPath: "/champions",
    rowSelector: "#championsImgs img.championData",
    historyKey: "abilityGuessHistory",
    inGameRerollAfter: 15,
    settingsButton: "Ability",
  },
  item: {
    route: "/game/item",
    heading: "Which item is this?",
    guessPath: "/item",
    listPath: "/items",
    rowSelector: "#championsImgs img.championData",
    historyKey: "itemGuessHistory",
    inGameRerollAfter: 10,
    settingsButton: "Item",
  },
  oldItem: {
    route: "/game/item/legacy",
    heading: "Which legacy item is this?",
    guessPath: "/oldItem",
    listPath: "/oldItems",
    rowSelector: "#championsImgs img.championData",
    historyKey: "oldItemGuessHistory",
    inGameRerollAfter: 10,
    settingsButton: "Legacy item",
  },
};

export function gameInfo(mode: GameMode): GameInfo {
  return GAMES[mode];
}

export function currentAnswer(token: string, mode: GameMode): string {
  return mode === "item" || mode === "oldItem"
    ? currentItemTargetName(token, mode)
    : currentTargetName(token, mode);
}

type PutOutcome = { ok: true } | { ok: false; message: string };

const PUT_WAIT_MS = 30_000;

// Chromium drops the PUT body once the page reloads, so the body is read in the route handler.
async function performReroll(
  page: Page,
  mode: GameMode,
  trigger: () => Promise<void>,
): Promise<void> {
  const endpoint = `/user/${mode}`;
  const url = `${resolveE2EEnv(process.env).apiUrl}${endpoint}`;
  const { promise: outcome, resolve: report } =
    Promise.withResolvers<PutOutcome>();

  const handler = async (route: Route): Promise<void> => {
    if (route.request().method() !== "PUT") {
      await route.fallback();
      return;
    }
    let response: APIResponse;
    try {
      response = await route.fetch();
    } catch (error) {
      report({
        ok: false,
        message: `PUT ${endpoint} could not reach the API: ${String(error)}`,
      });
      await route.abort("failed");
      return;
    }
    const text = await response.text();
    let status: unknown;
    try {
      const body: unknown = JSON.parse(text);
      status =
        typeof body === "object" && body !== null && "status" in body
          ? body.status
          : undefined;
    } catch {
      status = undefined;
    }
    if (!response.ok() || status !== "success") {
      report({
        ok: false,
        message: `PUT ${endpoint} failed: HTTP ${response.status()}, body status ${JSON.stringify(status)}, body ${text.slice(0, 200)}`,
      });
    } else {
      report({ ok: true });
    }
    await route.fulfill({ response });
  };

  await page.route(url, handler);
  try {
    const reloaded = page.waitForEvent("domcontentloaded", { timeout: 30_000 });
    reloaded.catch(() => undefined);
    await trigger();
    // Without a bound, a click that sends no PUT would only fail as a generic test timeout.
    let timer: NodeJS.Timeout | undefined;
    const missing = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new Error(
              `no PUT ${endpoint} was sent within ${PUT_WAIT_MS / 1000}s after the click`,
            ),
          ),
        PUT_WAIT_MS,
      );
    });
    let result: PutOutcome;
    try {
      result = await Promise.race([outcome, missing]);
    } finally {
      clearTimeout(timer);
    }
    if (!result.ok) {
      throw new Error(result.message);
    }
    await reloaded;
  } finally {
    await page.unroute(url, handler);
  }
}

export async function clickInGameReroll(
  page: Page,
  mode: GameMode,
): Promise<void> {
  await performReroll(page, mode, () =>
    page
      .locator("#guess-form")
      .getByRole("button", { name: "Reroll", exact: true })
      .click(),
  );
}

export async function rerollFromSettings(
  page: Page,
  mode: GameMode,
): Promise<void> {
  await performReroll(page, mode, async () => {
    await page.locator('[data-tooltip-content="Settings"]').click();
    await page
      .locator("#settingsModal")
      .getByRole("button", { name: gameInfo(mode).settingsButton, exact: true })
      .click();
  });
}
