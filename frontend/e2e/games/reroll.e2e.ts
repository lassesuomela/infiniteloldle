import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures";
import { guess, storedHistory, wrongNames } from "../support/play";
import { currentItemTargetName } from "../support/itemTargets";
import { currentTargetName } from "../support/targets";
import {
  clickInGameReroll,
  currentAnswer,
  gameInfo,
  rerollFromSettings,
} from "../support/reroll";
import type { GameInfo, GameMode } from "../support/reroll";

const MODES: readonly GameMode[] = [
  "champion",
  "splash",
  "ability",
  "item",
  "oldItem",
];
const UNKNOWN_TOKEN = `${"A".repeat(62)}==`;

function targetFromDb(token: string, mode: GameMode): string {
  return mode === "item" || mode === "oldItem"
    ? currentItemTargetName(token, mode)
    : currentTargetName(token, mode);
}

type Traffic = {
  documentLoads: () => number;
  puts: () => number;
  guessPosts: () => number;
};

function watchTraffic(
  page: Page,
  apiUrl: string,
  mode: GameMode,
  info: GameInfo,
): Traffic {
  let documentLoads = 0;
  let puts = 0;
  let guessPosts = 0;
  page.on("domcontentloaded", () => {
    documentLoads += 1;
  });
  page.on("request", (request) => {
    if (
      request.method() === "PUT" &&
      request.url() === `${apiUrl}/user/${mode}`
    ) {
      puts += 1;
    }
    if (
      request.method() === "POST" &&
      request.url() === `${apiUrl}${info.guessPath}`
    ) {
      guessPosts += 1;
    }
  });
  return {
    documentLoads: () => documentLoads,
    puts: () => puts,
    guessPosts: () => guessPosts,
  };
}

async function openGame(page: Page, info: GameInfo): Promise<void> {
  await page.goto(info.route);
  await expect(
    page.getByRole("heading", { name: info.heading, exact: true }),
  ).toBeVisible();
}

async function makeWrongGuesses(
  page: Page,
  info: GameInfo,
  names: string[],
  alreadyMade = 0,
): Promise<void> {
  const rows = page.locator(info.rowSelector);
  for (const [index, name] of names.entries()) {
    const made = alreadyMade + index + 1;
    expect(await guess(page, name, info.guessPath)).toMatchObject({
      status: "success",
      correctGuess: false,
      guessCount: made,
    });
    await expect(rows).toHaveCount(made);
    expect(await storedHistory(page, info.historyKey)).toHaveLength(made);
  }
}

async function expectFreshRoundAfterReroll(
  page: Page,
  token: string,
  mode: GameMode,
  info: GameInfo,
  pick: (answer: string) => Promise<string[]>,
): Promise<void> {
  await expect(
    page.getByRole("heading", { name: info.heading, exact: true }),
  ).toBeVisible();
  await expect(page.locator(info.rowSelector)).toHaveCount(0);
  expect(await storedHistory(page, info.historyKey)).toEqual([]);

  const newAnswer = currentAnswer(token, mode);
  expect(newAnswer).toBe(targetFromDb(token, mode));
  const [next] = await pick(newAnswer);
  if (next === undefined) {
    throw new Error("wrongNames returned no name");
  }

  expect(await guess(page, next, info.guessPath)).toMatchObject({
    status: "success",
    correctGuess: false,
    guessCount: 1,
  });
  await expect(page.locator(info.rowSelector)).toHaveCount(1);
  expect(await storedHistory(page, info.historyKey)).toHaveLength(1);
}

test.describe("gameInfo", () => {
  test("maps every mode to its route, guess endpoint, history key and reroll controls", () => {
    expect(MODES.map((mode) => gameInfo(mode))).toMatchObject([
      {
        route: "/",
        heading: "Start guessing your champion",
        guessPath: "/guess",
        listPath: "/champions",
        historyKey: "championGuessHistory",
        inGameRerollAfter: 15,
        settingsButton: "Champion",
      },
      {
        route: "/game/splash",
        heading: "Whose splash art is this?",
        guessPath: "/splash",
        listPath: "/champions",
        historyKey: "skinGuessHistory",
        inGameRerollAfter: 15,
        settingsButton: "Splash art",
      },
      {
        route: "/game/ability",
        heading: "Whose ability is this?",
        guessPath: "/ability",
        listPath: "/champions",
        historyKey: "abilityGuessHistory",
        inGameRerollAfter: 15,
        settingsButton: "Ability",
      },
      {
        route: "/game/item",
        heading: "Which item is this?",
        guessPath: "/item",
        listPath: "/items",
        historyKey: "itemGuessHistory",
        inGameRerollAfter: 10,
        settingsButton: "Item",
      },
      {
        route: "/game/item/legacy",
        heading: "Which legacy item is this?",
        guessPath: "/oldItem",
        listPath: "/oldItems",
        historyKey: "oldItemGuessHistory",
        inGameRerollAfter: 10,
        settingsButton: "Legacy item",
      },
    ]);
  });
});

test.describe("currentAnswer", () => {
  for (const mode of MODES) {
    test(`throws for a well-formed token with no user row: ${mode}`, () => {
      expect(() => currentAnswer(UNKNOWN_TOKEN, mode)).toThrow(/no user row/);
    });
  }

  test("reads the DB on every call, so it follows a target change", async ({
    player,
  }) => {
    const { page, token } = player;
    const info = gameInfo("champion");
    await openGame(page, info);

    const solved = currentAnswer(token, "champion");
    expect(solved).toBe(currentTargetName(token, "champion"));
    expect(await guess(page, solved, info.guessPath)).toMatchObject({
      status: "success",
      correctGuess: true,
      guessCount: 1,
    });

    const next = currentAnswer(token, "champion");
    expect(next).not.toBe(solved);
    expect(next).toBe(currentTargetName(token, "champion"));
  });
});

test.describe("in-game reroll", () => {
  for (const mode of MODES) {
    test(`in-game reroll: ${mode}`, async ({ player, request, e2eEnv }) => {
      test.slow();
      const { page, token } = player;
      const info = gameInfo(mode);
      await openGame(page, info);
      const traffic = watchTraffic(page, e2eEnv.apiUrl, mode, info);

      const answer = currentAnswer(token, mode);
      const wrong = await wrongNames(
        request,
        e2eEnv.apiUrl,
        info.listPath,
        answer,
        info.inGameRerollAfter,
      );
      const rerollButton = page
        .locator("#guess-form")
        .getByRole("button", { name: "Reroll", exact: true });

      await makeWrongGuesses(page, info, wrong.slice(0, -1));
      await expect(rerollButton).toHaveCount(0);

      await makeWrongGuesses(page, info, wrong.slice(-1), wrong.length - 1);
      await expect(rerollButton).toBeVisible();
      expect(traffic.documentLoads()).toBe(0);

      await clickInGameReroll(page, mode);

      expect(traffic.puts()).toBe(1);
      await expect.poll(() => traffic.documentLoads()).toBe(1);
      await expect(rerollButton).toHaveCount(0);
      await expectFreshRoundAfterReroll(page, token, mode, info, (newAnswer) =>
        wrongNames(request, e2eEnv.apiUrl, info.listPath, newAnswer, 1),
      );
      expect(traffic.guessPosts()).toBe(info.inGameRerollAfter + 1);
    });
  }
});

test.describe("settings reroll", () => {
  for (const mode of MODES) {
    test(`settings reroll: ${mode}`, async ({ player, request, e2eEnv }) => {
      const { page, token } = player;
      const info = gameInfo(mode);
      await openGame(page, info);
      const traffic = watchTraffic(page, e2eEnv.apiUrl, mode, info);

      const answer = currentAnswer(token, mode);
      await makeWrongGuesses(
        page,
        info,
        await wrongNames(request, e2eEnv.apiUrl, info.listPath, answer, 2),
      );
      expect(traffic.documentLoads()).toBe(0);

      await rerollFromSettings(page, mode);

      expect(traffic.puts()).toBe(1);
      await expect.poll(() => traffic.documentLoads()).toBe(1);
      await expectFreshRoundAfterReroll(page, token, mode, info, (newAnswer) =>
        wrongNames(request, e2eEnv.apiUrl, info.listPath, newAnswer, 1),
      );
      expect(traffic.guessPosts()).toBe(3);
    });
  }
});

test.describe("reroll helpers report a failed PUT", () => {
  async function useUnknownToken(page: Page): Promise<void> {
    await page.evaluate(
      (token) => localStorage.setItem("token", token),
      UNKNOWN_TOKEN,
    );
  }

  async function rejection(action: Promise<void>): Promise<string> {
    try {
      await action;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
    throw new Error("the reroll helper resolved although the PUT failed");
  }

  test("rerollFromSettings rejects with the endpoint and HTTP status and no reload", async ({
    player,
    e2eEnv,
  }) => {
    const { page } = player;
    const info = gameInfo("champion");
    await openGame(page, info);
    const traffic = watchTraffic(page, e2eEnv.apiUrl, "champion", info);
    await useUnknownToken(page);

    const message = await rejection(rerollFromSettings(page, "champion"));

    expect(message).toContain("/user/champion");
    expect(message).toContain("401");
    expect(traffic.puts()).toBe(1);
    expect(traffic.documentLoads()).toBe(0);
  });

  test("clickInGameReroll rejects with the endpoint and HTTP status and no reload", async ({
    player,
    request,
    e2eEnv,
  }) => {
    test.slow();
    const { page, token } = player;
    const info = gameInfo("item");
    await openGame(page, info);
    const traffic = watchTraffic(page, e2eEnv.apiUrl, "item", info);
    const answer = currentAnswer(token, "item");
    await makeWrongGuesses(
      page,
      info,
      await wrongNames(
        request,
        e2eEnv.apiUrl,
        info.listPath,
        answer,
        info.inGameRerollAfter,
      ),
    );
    await useUnknownToken(page);

    const message = await rejection(clickInGameReroll(page, "item"));

    expect(message).toContain("/user/item");
    expect(message).toContain("401");
    expect(traffic.puts()).toBe(1);
    expect(traffic.documentLoads()).toBe(0);
  });
});
