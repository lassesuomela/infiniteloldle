import type { Locator, Page } from "@playwright/test";
import { findUserByToken } from "../support/db";
import { expect, test } from "../support/fixtures";
import {
  clueThresholds,
  exactText,
  guess,
  storedHistory,
  wrongNames,
} from "../support/play";
import { currentTargetName } from "../support/targets";

const HEADING = "Start guessing your champion";
const HISTORY_KEY = "championGuessHistory";
const BASE64_WEBP = /^data:image\/webp;base64,.+/;

function rows(page: Page): Locator {
  return page.locator("#champions .champion-container");
}

function selectInput(page: Page): Locator {
  return page.locator("#guess-form").getByRole("combobox");
}

function optionNamed(page: Page, name: string): Locator {
  return page
    .getByRole("listbox")
    .getByRole("option")
    .filter({ hasText: exactText(name) });
}

async function expectNotOffered(
  page: Page,
  guessed: string[],
  stillOffered: string,
): Promise<void> {
  const input = selectInput(page);
  await input.click();
  await input.fill(stillOffered);
  await expect(optionNamed(page, stillOffered)).toHaveCount(1);
  for (const name of guessed) {
    await input.fill(name);
    await expect(page.getByRole("listbox")).toBeVisible();
    await expect(optionNamed(page, name)).toHaveCount(0);
  }
  await input.fill("");
  await input.press("Escape");
}

test.describe("champion game", () => {
  test("wrong guesses add rows, persist across reload and unlock clues at the configured thresholds", async ({
    player,
    request,
    e2eEnv,
  }) => {
    test.slow();
    const { page, token } = player;
    const thresholds = (await clueThresholds(request, e2eEnv.apiUrl)).champion;
    const answer = currentTargetName(token, "champion");
    const wrong = await wrongNames(
      request,
      e2eEnv.apiUrl,
      "/champions",
      answer,
      thresholds.splashClueThreshold,
    );

    await expect(page.getByRole("heading", { name: HEADING })).toBeVisible();
    await expect(page.locator("#clue-box")).toHaveCount(0);

    let previousCount = 0;
    for (const [index, name] of wrong.entries()) {
      const made = index + 1;
      const result = await guess(page, name, "/guess");
      expect(result).toMatchObject({
        status: "success",
        correctGuess: false,
        guessCount: previousCount + 1,
      });
      previousCount = result.guessCount;
      await expect(rows(page)).toHaveCount(made);
      expect(await storedHistory(page, HISTORY_KEY)).toHaveLength(made);

      if (made === 1) {
        await expect(page.locator("#clue-box")).toHaveCount(0);
      }

      if (made === 2) {
        await expect(page.locator("#clue-box")).toBeVisible();
        const abilityLocked = page.getByRole("button", {
          name: `Ability Clue (${thresholds.abilityClueThreshold - 2} more)`,
          exact: true,
        });
        const splashLocked = page.getByRole("button", {
          name: `Splash Clue (${thresholds.splashClueThreshold - 2} more)`,
          exact: true,
        });
        await expect(abilityLocked).toBeDisabled();
        await expect(splashLocked).toBeDisabled();
      }

      if (made === 3) {
        const stillOffered = wrong[3];
        if (stillOffered === undefined) {
          throw new Error(
            "the splash clue threshold must leave a fourth wrong name",
          );
        }
        await expectNotOffered(page, wrong.slice(0, 3), stillOffered);

        await page.reload();
        await expect(
          page.getByRole("heading", { name: HEADING }),
        ).toBeVisible();
        await expect(rows(page)).toHaveCount(3);
        expect(await storedHistory(page, HISTORY_KEY)).toHaveLength(3);
      }

      if (made === thresholds.abilityClueThreshold) {
        const clueResponse = page.waitForResponse(
          (response) =>
            response.url() === `${e2eEnv.apiUrl}/clue/champion/ability`,
        );
        await page
          .getByRole("button", { name: "Show Ability Clue", exact: true })
          .click();
        expect(await (await clueResponse).json()).toMatchObject({
          status: "success",
        });
        await expect(page.locator('img[alt="ability clue"]')).toHaveAttribute(
          "src",
          BASE64_WEBP,
        );
        await expect(
          page.getByRole("button", { name: "Hide Ability Clue", exact: true }),
        ).toBeVisible();
      }

      if (made === thresholds.splashClueThreshold) {
        const clueResponse = page.waitForResponse(
          (response) =>
            response.url() === `${e2eEnv.apiUrl}/clue/champion/splash`,
        );
        await page
          .getByRole("button", { name: "Show Splash Clue", exact: true })
          .click();
        expect(await (await clueResponse).json()).toMatchObject({
          status: "success",
        });
        await expect(page.locator('img[alt="splash clue"]')).toHaveAttribute(
          "src",
          BASE64_WEBP,
        );
        await expect(page.locator('img[alt="ability clue"]')).toHaveCount(0);
      }
    }

    expect(previousCount).toBe(thresholds.splashClueThreshold);
  });

  test("correct guess shows the victory screen and Next starts a new round", async ({
    player,
    request,
    e2eEnv,
  }) => {
    test.slow();
    const { page, token } = player;
    const { splashClueThreshold } = (
      await clueThresholds(request, e2eEnv.apiUrl)
    ).champion;
    const answer = currentTargetName(token, "champion");
    const wrong = await wrongNames(
      request,
      e2eEnv.apiUrl,
      "/champions",
      answer,
      splashClueThreshold,
    );
    const before = findUserByToken(token);
    expect(before).not.toBeNull();

    for (const name of wrong) {
      expect(await guess(page, name, "/guess")).toMatchObject({
        status: "success",
        correctGuess: false,
      });
    }
    await expect(rows(page)).toHaveCount(splashClueThreshold);

    const result = await guess(page, answer, "/guess");
    expect(result).toMatchObject({
      status: "success",
      correctGuess: true,
      guessCount: splashClueThreshold + 1,
    });

    const victory = page.getByRole("dialog");
    await expect(
      victory.getByRole("heading", { level: 1, name: "Victory!" }),
    ).toBeVisible();
    await expect(victory.getByRole("heading", { level: 2 })).toHaveText(answer);
    await expect(
      victory.getByText(`It took ${splashClueThreshold + 1} tries`, {
        exact: true,
      }),
    ).toBeVisible();
    // react-select sets visibility: hidden on its input while disabled, which getByRole skips by default.
    await expect(
      page
        .locator("#guess-form")
        .getByRole("combobox", { includeHidden: true }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Next", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Guess", exact: true }),
    ).toHaveCount(0);
    expect(await storedHistory(page, HISTORY_KEY)).toEqual([]);
    await expect
      .poll(
        () =>
          findUserByToken(token)?.currentChampion ?? before?.currentChampion,
      )
      .not.toBe(before?.currentChampion);

    await victory
      .getByRole("button", { name: "Play again", exact: true })
      .click();
    await expect(victory).toBeHidden();

    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(rows(page)).toHaveCount(0);
    await expect(selectInput(page)).toBeEnabled();
    await expect(page.locator("#clue-box")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Guess", exact: true }),
    ).toBeVisible();
  });

  test("guessing the answer first shows First try", async ({ player }) => {
    const { page, token } = player;
    const answer = currentTargetName(token, "champion");

    const result = await guess(page, answer, "/guess");
    expect(result).toMatchObject({
      status: "success",
      correctGuess: true,
      guessCount: 1,
    });

    const victory = page.getByRole("dialog");
    await expect(
      victory.getByRole("heading", { level: 1, name: "Victory!" }),
    ).toBeVisible();
    await expect(victory.getByRole("heading", { level: 2 })).toHaveText(answer);
    await expect(victory.getByText("First try", { exact: true })).toBeVisible();
    expect(await storedHistory(page, HISTORY_KEY)).toEqual([]);
  });
});
