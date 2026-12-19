import { expect, test } from "../support/fixtures";
import { guess, storedHistory, wrongNames } from "../support/play";
import { currentItemTargetName } from "../support/itemTargets";

const BASE64_WEBP = /^data:image\/webp;base64,.+/;
const ROWS = "#championsImgs img.championData";

test("item: sprite, two wrong guesses, then victory", async ({
  player,
  request,
  e2eEnv,
}) => {
  const { page, token } = player;
  await page.getByRole("link", { name: "Item", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Which item is this?" }),
  ).toBeVisible();
  await expect(page.locator("#spriteImg")).toHaveAttribute(
    "src",
    /^\/items\/\d+\.webp$/,
  );

  const answer = currentItemTargetName(token, "item");
  const wrong = await wrongNames(request, e2eEnv.apiUrl, "/items", answer, 2);
  const rows = page.locator(ROWS);

  for (const [index, name] of wrong.entries()) {
    const made = index + 1;
    expect(await guess(page, name, "/item")).toMatchObject({
      status: "success",
      correctGuess: false,
      guessCount: made,
    });
    await expect(rows).toHaveCount(made);
    expect(await storedHistory(page, "itemGuessHistory")).toHaveLength(made);
  }

  expect(await guess(page, answer, "/item")).toMatchObject({
    status: "success",
    correctGuess: true,
    guessCount: 3,
  });
  const victory = page.getByRole("dialog");
  await expect(
    victory.getByRole("heading", { level: 1, name: "Victory!" }),
  ).toBeVisible();
  await expect(victory.getByRole("heading", { level: 2 })).toHaveText(answer);
  await expect(
    victory.getByText("It took 3 tries", { exact: true }),
  ).toBeVisible();
  expect(await storedHistory(page, "itemGuessHistory")).toEqual([]);
});

test("legacy item: first-try victory", async ({ player }) => {
  const { page, token } = player;
  await page.getByRole("link", { name: "Legacy item", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Which legacy item is this?" }),
  ).toBeVisible();
  await expect(page.locator("#spriteImg")).toHaveAttribute("src", BASE64_WEBP);

  const answer = currentItemTargetName(token, "oldItem");

  expect(await guess(page, answer, "/oldItem")).toMatchObject({
    status: "success",
    correctGuess: true,
    guessCount: 1,
  });
  await expect(page.locator(ROWS)).toHaveCount(1);
  const victory = page.getByRole("dialog");
  await expect(
    victory.getByRole("heading", { level: 1, name: "Victory!" }),
  ).toBeVisible();
  await expect(victory.getByRole("heading", { level: 2 })).toHaveText(answer);
  await expect(victory.getByText("First try", { exact: true })).toBeVisible();
  expect(await storedHistory(page, "oldItemGuessHistory")).toEqual([]);
});

test.describe("currentItemTargetName", () => {
  for (const mode of ["item", "oldItem"] as const) {
    test(`throws for a well-formed token with no user row: ${mode}`, () => {
      expect(() => currentItemTargetName(`${"A".repeat(62)}==`, mode)).toThrow(
        /no user row/,
      );
    });
  }
});
