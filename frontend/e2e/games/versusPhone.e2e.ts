import { devices } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
  answerOf,
  createLobby,
  expect,
  guess,
  joinByLink,
  leaveGame,
  nickname,
  setOnlyMode,
  setRounds,
  startGame,
  test,
} from "../support/versusRoom";

test.use({ ...devices["Pixel 7"] });

async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const overflow = () =>
    page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      return scrollWidth - clientWidth;
    });
  await expect.poll(overflow).toBeLessThanOrEqual(0);
}

test("two players on phones set up and finish a game", async ({
  player,
  newGuest,
}) => {
  test.slow();
  const host = player.page;
  const { code, link } = await createLobby(host);
  await expectNoSidewaysScroll(host);

  await host.getByRole("button", { name: "Edit", exact: true }).click();
  const sheet = host.getByRole("dialog", { name: "Room settings" });
  await setRounds(host, 1);
  await setOnlyMode(host, "Champion");
  await expectNoSidewaysScroll(host);
  await sheet.getByRole("button", { name: "Back to lobby" }).click();
  await expect(sheet).toHaveCount(0);

  const guest = await newGuest();
  await joinByLink(guest, link);
  await expect(guest.getByText("Rounds", { exact: true })).toBeVisible();
  await expect(guest.getByText("90 s", { exact: true })).toBeVisible();
  await startGame(host, [guest]);
  await guess(guest, await answerOf(code, 1));
  await expect(
    guest.getByRole("heading", { name: "You got it first!" }),
  ).toBeVisible();
  await expectNoSidewaysScroll(guest);

  const guestName = await nickname(guest);
  for (const page of [host, guest]) {
    // The round list is closed until asked for.
    await page
      .getByRole("button", { name: "Round winners" })
      .click({ timeout: 30_000 });
    await expect(
      page.getByRole("list", { name: "Round winners" }),
    ).toContainText(guestName);
    await expect(
      page.getByRole("table", { name: "Round by round" }),
    ).toHaveCount(0);
    await expectNoSidewaysScroll(page);
  }
  // The results screen asks before leaving.
  await leaveGame(guest);
  await leaveGame(host);
});
