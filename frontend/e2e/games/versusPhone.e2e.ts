import { devices } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
  answerOf,
  createLobby,
  expect,
  guess,
  joinByLink,
  leaveRoom,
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
  await expect(guest.getByText(/^8 players · 1 rounds? · 90 s$/)).toBeVisible();
  await startGame(host, [guest]);
  await guess(guest, await answerOf(code, 1));
  await expect(guest.getByRole("heading", { name: "Victory!" })).toBeVisible();
  await expectNoSidewaysScroll(guest);

  const guestName = await nickname(guest);
  for (const page of [host, guest]) {
    await expect(
      page.getByRole("list", { name: "Round winners" }),
    ).toContainText(guestName, { timeout: 30_000 });
    await expect(
      page.getByRole("table", { name: "Round by round" }),
    ).toHaveCount(0);
    await expectNoSidewaysScroll(page);
  }
  await leaveRoom(guest);
  await leaveRoom(host);
});
