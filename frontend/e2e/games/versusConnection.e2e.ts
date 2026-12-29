import type { APIRequestContext, Page } from "@playwright/test";
import { wrongNames } from "../support/play";
import { controlLine, restartApi } from "../support/versusFaults";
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
  versusSockets,
} from "../support/versusRoom";
import type { Mode } from "../support/versusRoom";

// The dialog, since the line for screen readers says it too.
const paused = (page: Page) =>
  page.getByRole("dialog", { name: "Game paused" });

// One round without a clock, so only the players can end it.
async function setUpRound(host: Page, mode: Mode): Promise<void> {
  await setRounds(host, 1);
  await setOnlyMode(host, mode);
  const off = host
    .locator(".vs-settings")
    .getByRole("button", { name: "Off", exact: true });
  await off.click();
  await expect(off).toHaveAttribute("aria-pressed", "true");
}

async function wrongChampion(
  request: APIRequestContext,
  apiUrl: string,
  answer: string,
): Promise<string> {
  const [miss] = await wrongNames(request, apiUrl, "/champions", answer, 1);
  if (!miss) throw new Error("Needs a second champion");
  return miss;
}

test("a dropped player pauses the game and comes back to it", async ({
  player,
  newGuest,
  request,
  e2eEnv,
}) => {
  test.setTimeout(180_000);
  const host = player.page;
  const { code, link } = await createLobby(host);
  await setUpRound(host, "Champion");
  const guest = await newGuest();
  const line = await controlLine(guest);
  const other = await newGuest();
  await joinByLink(guest, link);
  await joinByLink(other, link);
  const guestName = await nickname(guest);
  await startGame(host, [guest, other]);

  const answer = await answerOf(code, 1);
  const miss = await wrongChampion(request, e2eEnv.apiUrl, answer);
  const guesses = guest.locator("#champions .champion-container");
  await guess(guest, miss);
  await expect(guesses).toHaveCount(1);

  await line.cut();
  await expect(guest.getByText("Reconnecting…")).toBeVisible();
  await expect(paused(host)).toContainText(`${guestName} lost connection.`);
  await expect(paused(other)).toBeVisible();
  await expect(other.getByRole("button", { name: "Resume now" })).toHaveCount(
    0,
  );
  line.restore();
  for (const page of [host, guest, other]) {
    await expect(paused(page)).toHaveCount(0, { timeout: 20_000 });
  }
  await expect(guest.getByRole("alertdialog")).toHaveCount(0);
  await expect(guesses).toHaveCount(1);

  // The host doesn't wait this time, and the guest still gets back in.
  await line.cut();
  await host.getByRole("button", { name: "Resume now" }).click();
  await expect(paused(host)).toHaveCount(0);
  const guestScore = host
    .getByRole("list", { name: "Scoreboard" })
    .getByRole("listitem")
    .filter({ hasText: guestName });
  await expect(guestScore).toContainText("Left the round");
  line.restore();
  await expect(guestScore).toContainText("Guessing", { timeout: 20_000 });
  await expect(guest.getByRole("alertdialog")).toHaveCount(0);
  await expect(guesses).toHaveCount(1);
  await guess(guest, answer);
  await expect(
    host.getByRole("heading", { name: `${guestName} got it first` }),
  ).toBeVisible();

  await leaveGame(guest);
  await leaveGame(other);
  await expect(host.getByText(/^Game over/).first()).toBeVisible();
  await leaveGame(host);
});

test("the host role passes on when the host leaves or drops out", async ({
  player,
  newGuest,
}) => {
  test.setTimeout(180_000);
  const first = player.page;
  const { code, link } = await createLobby(first);
  await setUpRound(first, "Champion");
  const second = await newGuest();
  const line = await controlLine(second);
  await joinByLink(second, link);
  const third = await newGuest();
  await joinByLink(third, link);

  await leaveRoom(first);
  await expect(
    second.getByRole("button", { name: "Start game" }),
  ).toBeVisible();
  await joinByLink(first, link);
  await startGame(second, [third, first]);
  const answer = await answerOf(code, 1);

  await line.cut();
  await expect(paused(third)).toBeVisible();
  // Nobody left can cut the wait short, so the held seat runs out after 30 s.
  await expect(paused(third)).toHaveCount(0, { timeout: 45_000 });
  await guess(first, answer);
  await expect(
    first.getByRole("heading", { name: "You got it first!" }),
  ).toBeVisible();

  // The third player joined before the first one came back.
  const backToLobby = { name: "Back to lobby" };
  await expect(third.getByRole("button", backToLobby)).toBeVisible({
    timeout: 30_000,
  });
  await expect(first.getByText(/^Game over/).first()).toBeVisible();
  await expect(first.getByRole("button", backToLobby)).toHaveCount(0);
  await third.getByRole("button", backToLobby).click();
  await startGame(third, [first]);
  await expect(first.getByRole("list", { name: "Scoreboard" })).toBeVisible();

  await leaveGame(first);
  await expect(third.getByText(/^Game over/).first()).toBeVisible();
  await leaveGame(third);
});

test("a server restart keeps the round and its guesses", async ({
  player,
  newGuest,
  request,
  e2eEnv,
}) => {
  test.setTimeout(180_000);
  const host = player.page;
  const hostSockets = versusSockets(host);
  const { code, link } = await createLobby(host);
  // The restarted server has to make the round's picture again.
  await setUpRound(host, "Splash");
  const guest = await newGuest();
  const guestSockets = versusSockets(guest);
  await joinByLink(guest, link);
  await startGame(host, [guest]);

  const answer = await answerOf(code, 1);
  const miss = await wrongChampion(request, e2eEnv.apiUrl, answer);
  const guesses = guest.locator(".vs-tiles > *");
  await guess(guest, miss);
  await expect(guesses).toHaveCount(1);

  const hostBefore = hostSockets.length;
  const guestBefore = guestSockets.length;
  await restartApi(e2eEnv.apiUrl);
  await expect
    .poll(() => hostSockets.length, { timeout: 30_000 })
    .toBeGreaterThan(hostBefore);
  await expect
    .poll(() => guestSockets.length, { timeout: 30_000 })
    .toBeGreaterThan(guestBefore);
  for (const page of [host, guest]) {
    // Hidden while the game is paused or the page is reconnecting.
    await expect(page.locator("#spriteImg")).toBeVisible({ timeout: 40_000 });
    await expect(paused(page)).toHaveCount(0);
  }
  await expect(guesses).toHaveCount(1);
  await guess(host, answer);
  await expect(
    host.getByRole("heading", { name: "You got it first!" }),
  ).toBeVisible();

  await leaveGame(guest);
  await expect(host.getByText(/^Game over/).first()).toBeVisible();
  await leaveGame(host);
});
