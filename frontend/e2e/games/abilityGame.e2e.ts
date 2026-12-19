import { expect, test } from "../support/fixtures";
import {
  clueThresholds,
  guess,
  storedHistory,
  wrongNames,
} from "../support/play";
import { currentTargetName } from "../support/targets";

const BASE64_WEBP = /^data:image\/webp;base64,.+/;

test("ability: sprite, splash clue and victory", async ({
  player,
  request,
  e2eEnv,
}) => {
  test.slow();
  const { page, token } = player;
  await page.getByRole("link", { name: "Ability", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Whose ability is this?" }),
  ).toBeVisible();
  await expect(page.locator("#abilityImg")).toHaveAttribute("src", BASE64_WEBP);

  const { splashClueThreshold } = (await clueThresholds(request, e2eEnv.apiUrl))
    .ability;
  const answer = currentTargetName(token, "ability");
  const wrong = await wrongNames(
    request,
    e2eEnv.apiUrl,
    "/champions",
    answer,
    splashClueThreshold,
  );
  const rows = page.locator("#championsImgs img.championData");

  for (const [index, name] of wrong.entries()) {
    const made = index + 1;
    expect(await guess(page, name, "/ability")).toMatchObject({
      status: "success",
      correctGuess: false,
      guessCount: made,
    });
    await expect(rows).toHaveCount(made);
    expect(await storedHistory(page, "abilityGuessHistory")).toHaveLength(made);

    if (made === 2) {
      await expect(
        page.getByRole("button", {
          name: `Splash Clue (${splashClueThreshold - 2} more)`,
          exact: true,
        }),
      ).toBeDisabled();
    }
  }

  const clueResponse = page.waitForResponse(
    (response) => response.url() === `${e2eEnv.apiUrl}/clue/ability/splash`,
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

  expect(await guess(page, answer, "/ability")).toMatchObject({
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
  expect(await storedHistory(page, "abilityGuessHistory")).toEqual([]);
});
