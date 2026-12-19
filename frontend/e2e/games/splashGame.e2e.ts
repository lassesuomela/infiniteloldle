import { expect, test } from "../support/fixtures";
import {
  clueThresholds,
  guess,
  storedHistory,
  wrongNames,
} from "../support/play";
import { currentTargetName } from "../support/targets";

const BASE64_WEBP = /^data:image\/webp;base64,.+/;

test("splash: sprite, ability clue and victory", async ({
  player,
  request,
  e2eEnv,
}) => {
  test.slow();
  const { page, token } = player;
  await page.getByRole("link", { name: "Splash", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Whose splash art is this?" }),
  ).toBeVisible();
  await expect(page.locator("#spriteImg")).toHaveAttribute("src", BASE64_WEBP);

  const { abilityClueThreshold } = (
    await clueThresholds(request, e2eEnv.apiUrl)
  ).splash;
  const answer = currentTargetName(token, "splash");
  const wrong = await wrongNames(
    request,
    e2eEnv.apiUrl,
    "/champions",
    answer,
    abilityClueThreshold,
  );
  const rows = page.locator("#championsImgs img.championData");

  for (const [index, name] of wrong.entries()) {
    const made = index + 1;
    expect(await guess(page, name, "/splash")).toMatchObject({
      status: "success",
      correctGuess: false,
      guessCount: made,
    });
    await expect(rows).toHaveCount(made);
    expect(await storedHistory(page, "skinGuessHistory")).toHaveLength(made);

    if (made === 2) {
      await expect(
        page.getByRole("button", {
          name: `Ability Clue (${abilityClueThreshold - 2} more)`,
          exact: true,
        }),
      ).toBeDisabled();
    }
  }

  const clueResponse = page.waitForResponse(
    (response) => response.url() === `${e2eEnv.apiUrl}/clue/splash/ability`,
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

  expect(await guess(page, answer, "/splash")).toMatchObject({
    status: "success",
    correctGuess: true,
    guessCount: abilityClueThreshold + 1,
  });
  const victory = page.getByRole("dialog");
  await expect(
    victory.getByRole("heading", { level: 1, name: "Victory!" }),
  ).toBeVisible();
  await expect(victory.getByRole("heading", { level: 2 })).toHaveText(answer);
  await expect(
    victory.getByText(`It took ${abilityClueThreshold + 1} tries`, {
      exact: true,
    }),
  ).toBeVisible();
  expect(await storedHistory(page, "skinGuessHistory")).toEqual([]);
});
