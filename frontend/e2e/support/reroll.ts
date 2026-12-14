import type { Page, Route } from "@playwright/test";
import type { GuessPath } from "./play";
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

// Chromium drops the PUT body once the page reloads, so the body is read in the route handler.
async function performReroll(page: Page, mode: GameMode, trigger: () => Promise<void>): Promise<void> {
  const endpoint = `/user/${mode}`;
  const matches = (url: URL): boolean => url.pathname.endsWith(`/api${endpoint}`);
  let report: (outcome: PutOutcome) => void = () => undefined;
  const outcome = new Promise<PutOutcome>((resolve) => {
    report = resolve;
  });

  const handler = async (route: Route): Promise<void> => {
    if (route.request().method() !== "PUT") {
      await route.fallback();
      return;
    }
    const response = await route.fetch();
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    const status =
      typeof body === "object" && body !== null && "status" in body ? body.status : undefined;
    if (!response.ok() || status !== "success") {
      report({
        ok: false,
        message: `PUT ${endpoint} failed: HTTP ${response.status()}, body status ${JSON.stringify(status)}`,
      });
    } else {
      report({ ok: true });
    }
    await route.fulfill({ response });
  };

  await page.route(matches, handler);
  try {
    const reloaded = page.waitForEvent("domcontentloaded", { timeout: 30_000 });
    reloaded.catch(() => undefined);
    await trigger();
    const result = await outcome;
    if (!result.ok) {
      throw new Error(result.message);
    }
    await reloaded;
  } finally {
    await page.unroute(matches, handler);
  }
}

export async function clickInGameReroll(page: Page, mode: GameMode): Promise<void> {
  await performReroll(page, mode, () =>
    page.locator("#guess-form").getByRole("button", { name: "Reroll", exact: true }).click(),
  );
}

export async function rerollFromSettings(page: Page, mode: GameMode): Promise<void> {
  await performReroll(page, mode, async () => {
    await page.locator('[data-tooltip-content="Settings"]').click();
    await page
      .locator("#settingsModal")
      .getByRole("button", { name: gameInfo(mode).settingsButton, exact: true })
      .click();
  });
}
