import type { Page } from "@playwright/test";
import {
  answerOf,
  createLobby,
  expect,
  guess,
  joinByLink,
  leaveGame,
  leaveRoom,
  nickname,
  setOnlyMode,
  setRounds,
  startGame,
  test,
} from "../support/versusRoom";

const PICTURE_MODES = [
  {
    mode: "Splash",
    heading: "Whose splash art is this?",
    image: "#spriteImg",
  },
  { mode: "Ability", heading: "Whose ability is this?", image: "#abilityImg" },
  { mode: "Item", heading: "Which item is this?", image: "#spriteImg" },
  {
    mode: "Legacy item",
    heading: "Which legacy item is this?",
    image: "#spriteImg",
  },
] as const;

for (const { mode, heading, image } of PICTURE_MODES) {
  test(`${mode}: the picture shows and the answer wins`, async ({
    player,
    newGuest,
  }) => {
    test.slow();
    const host = player.page;
    const { code, link } = await createLobby(host);
    await setOnlyMode(host, mode);
    const guest = await newGuest();
    await joinByLink(guest, link);
    const guestName = await nickname(guest);
    await startGame(host, [guest]);

    const expectPicture = async (page: Page) => {
      await expect(page.getByRole("heading", { name: heading })).toBeVisible({
        timeout: 20_000,
      });
      const picture = page.locator(image);
      await expect(picture).toHaveAttribute(
        "src",
        /^data:image\/webp;base64,.+/,
      );
      await expect
        .poll(() =>
          picture.evaluate((img: HTMLImageElement) => img.naturalWidth),
        )
        .toBeGreaterThan(0);
    };
    await expectPicture(host);
    await expectPicture(guest);
    await guest.reload();
    await expectPicture(guest);

    const answer = await answerOf(code, 1);
    await guess(guest, answer);
    await expect(
      guest.getByRole("heading", { name: "Victory!" }),
    ).toBeVisible();
    await expect(
      host.getByRole("heading", { name: `${guestName} got it first` }),
    ).toBeVisible();
    await expect(
      host.getByRole("heading", { name: answer, exact: true }),
    ).toBeVisible();

    await leaveGame(guest);
    await expect(host.getByText(/^Game over/).first()).toBeVisible();
    await leaveRoom(host);
  });
}

test("speed scoring: every solver scores, and an unsolved round times out", async ({
  player,
  newGuest,
}) => {
  test.setTimeout(180_000);
  const host = player.page;
  const { code, link } = await createLobby(host);
  await setRounds(host, 2);
  await setOnlyMode(host, "Champion");
  const limit = host.getByRole("button", { name: "30 s", exact: true });
  await limit.click();
  await expect(limit).toHaveAttribute("aria-pressed", "true");
  // Not check(): the server confirms the change, so it isn't checked right after the click.
  const speed = host.getByRole("radio", { name: /^Speed scoring/ });
  await speed.click();
  await expect(speed).toBeChecked();

  const guest = await newGuest();
  await joinByLink(guest, link);
  const hostName = await nickname(host);
  const guestName = await nickname(guest);
  await startGame(host, [guest]);

  const first = await answerOf(code, 1);
  await guess(host, first);
  await expect(host.getByRole("heading", { name: "Solved!" })).toBeVisible();
  await expect(guest.getByText(`${hostName} solved it in`)).toBeVisible();
  await guess(guest, first);
  for (const page of [host, guest]) {
    await expect(
      page.getByRole("heading", { name: first, exact: true }),
    ).toBeVisible();
    for (const [name, place] of [
      [hostName, "1st"],
      [guestName, "2nd"],
    ] as const) {
      const row = page.getByRole("row").filter({ hasText: name });
      await expect(row).toContainText(`Solved, ${place}`);
      await expect(row.locator(".vs-gold")).toHaveText(/^\+\d+$/);
    }
  }

  const second = await answerOf(code, 2);
  for (const page of [host, guest]) {
    await expect(
      page.getByRole("heading", { name: "Nobody got it" }),
    ).toBeVisible({ timeout: 60_000 });
    // Exact, since the line for screen readers also says it.
    await expect(
      page.getByText(`The answer was ${second}`, { exact: true }),
    ).toBeVisible();
  }

  await leaveGame(guest);
  await expect(host.getByText(/^Game over/).first()).toBeVisible();
  await leaveRoom(host);
});
