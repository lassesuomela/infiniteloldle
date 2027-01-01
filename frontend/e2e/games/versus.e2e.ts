import type { Page, WebSocket } from "@playwright/test";
import { wrongNames } from "../support/play";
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

const openCount = (sockets: WebSocket[]) =>
  sockets.filter((socket) => !socket.isClosed()).length;

const rows = (page: Page) => page.locator("#champions .champion-container");

test("two players join by invite link and play champion rounds, then a second game", async ({
  player,
  newGuest,
  request,
  e2eEnv,
}) => {
  test.setTimeout(150_000);
  const host = player.page;
  const hostSockets = versusSockets(host);
  await host.getByRole("link", { name: "Versus", exact: true }).click();
  await expect(
    host.getByRole("button", { name: "Create lobby" }),
  ).toBeEnabled();
  expect(hostSockets).toHaveLength(0);
  const canonical = host.locator('link[rel="canonical"]');
  await expect(canonical).toHaveCount(1);
  await expect(canonical).toHaveAttribute(
    "href",
    "https://www.infiniteloldle.com/game/versus",
  );
  await expect(host.locator('meta[name="description"]')).toHaveCount(1);
  const { code, link } = await createLobby(host);
  expect(link).toBe(`${e2eEnv.webUrl}/game/versus/${code}`);

  await setRounds(host, 2);
  await setOnlyMode(host, "Champion");
  await expect(
    host.getByRole("button", { name: "Champion", exact: true }),
  ).toBeDisabled();

  // The guest has never visited, so the app creates a profile and reloads.
  const guest = await newGuest();
  const guestSockets = versusSockets(guest);
  await joinByLink(guest, link);
  await expect(guest).toHaveURL(`${e2eEnv.webUrl}/game/versus`);

  await guest.getByLabel("Message").fill("good luck");
  await guest.getByRole("button", { name: "Send" }).click();
  await expect(host.getByText("good luck")).toBeVisible();

  await expect(host.getByRole("button", { name: "Start game" })).toBeDisabled();
  await startGame(host, [guest]);

  // Round 1: the guest misses, refreshes, and the host solves it.
  const first = await answerOf(code, 1);
  const [miss] = await wrongNames(
    request,
    e2eEnv.apiUrl,
    "/champions",
    first,
    1,
  );
  if (!miss) throw new Error("Needs a second champion");
  await guess(guest, miss);
  await expect(rows(guest)).toHaveCount(1);
  await expect(rows(host)).toHaveCount(0);

  await guest.reload();
  await expect(rows(guest)).toHaveCount(1);
  await expect(guest.getByText("Game paused")).toHaveCount(0);

  await guess(host, first);
  await expect(
    host.getByRole("heading", { name: "You got it first!" }),
  ).toBeVisible();
  await expect(
    guest.getByRole("heading", {
      name: `${await nickname(host)} got it first`,
    }),
  ).toBeVisible();

  // Round 2: the guest solves it, which ends the game.
  const second = await answerOf(code, 2);
  await guess(guest, second);
  await expect(
    guest.getByRole("heading", { name: "You got it first!" }),
  ).toBeVisible();

  for (const page of [host, guest]) {
    // The last result stays up for 15 s first.
    await expect(page.getByText("Game over · 2 rounds")).toBeVisible({
      timeout: 30_000,
    });
  }

  await host.getByRole("button", { name: "Back to lobby" }).click();
  await expect(guest.getByRole("button", { name: "Ready up" })).toBeVisible();

  // The second game starts from nothing, so the first game's guess can be made again.
  await startGame(host, [guest]);
  const third = await answerOf(code, 1);
  for (const page of [host, guest]) {
    const scores = page
      .getByRole("list", { name: "Scoreboard" })
      .locator("li > strong");
    await expect(scores).toHaveText(["0", "0"]);
  }
  const [again] = await wrongNames(
    request,
    e2eEnv.apiUrl,
    "/champions",
    third,
    1,
  );
  if (!again) throw new Error("Needs a second champion");
  // The countdown shows no guesses either way.
  await expect(guest.locator("#guess-form")).toBeVisible({ timeout: 20_000 });
  await expect(rows(guest)).toHaveCount(0);
  await guess(guest, again);
  await expect(rows(guest)).toHaveCount(1);
  await guess(guest, third);
  await expect(
    guest.getByRole("heading", { name: "You got it first!" }),
  ).toBeVisible();

  await expect(guest.locator(".vs-victory__scores strong")).toHaveText([
    "1",
    "0",
  ]);

  await leaveGame(guest);
  await host.getByRole("button", { name: "Back to lobby" }).click();
  await expect(host.getByText("Invite players to start")).toBeVisible();
  // Only the newest: Playwright never reports a reloaded page's socket closed.
  await expect.poll(() => guestSockets.at(-1)?.isClosed()).toBe(true);

  await leaveRoom(host);
});

test("refuses a burst of new lobbies and drops the connection", async ({
  player,
}) => {
  const { page } = player;
  const sockets = versusSockets(page);
  await page.getByRole("link", { name: "Versus", exact: true }).click();
  const create = page.getByRole("button", { name: "Create lobby" });
  const leave = page.getByRole("button", { name: "Leave" });
  const refusal = page.getByRole("alert").filter({ hasText: "Too many" });

  // Each attempt opens a new connection, so the limit has to follow the user.
  for (let attempt = 0; attempt < 8; attempt++) {
    await create.click();
    await expect(leave.or(refusal)).toBeVisible();
    if (await refusal.isVisible()) break;
    await leave.click();
  }

  await expect(refusal).toBeVisible();
  expect(sockets.length).toBeGreaterThan(1);
  await expect.poll(() => openCount(sockets)).toBe(0);
});
