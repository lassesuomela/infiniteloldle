import type { Page, WebSocket } from "@playwright/test";
import { findUserByToken } from "../support/db";
import { expect, test } from "../support/fixtures";
import {
  assertNoProductionHits,
  installNetworkGuard,
} from "../support/network";
import { exactText, wrongNames } from "../support/play";
import { roundAnswer } from "../support/versus";

async function guess(page: Page, name: string): Promise<void> {
  const input = page.locator("#guess-form").getByRole("combobox");
  await input.click();
  await input.fill(name);
  await page
    .getByRole("listbox")
    .getByRole("option")
    .filter({ hasText: exactText(name) })
    .click();
  await page.getByRole("button", { name: "Guess", exact: true }).click();
}

async function answerOf(code: string, number: number): Promise<string> {
  await expect
    .poll(() => roundAnswer(code, number), { timeout: 30_000 })
    .not.toBeNull();
  return roundAnswer(code, number) ?? "";
}

async function nickname(page: Page): Promise<string> {
  const token = await page.evaluate(() => localStorage.getItem("token"));
  const user = findUserByToken(token ?? "");
  if (!user) throw new Error("No user row for the player's token");
  return user.nickname;
}

function versusSockets(page: Page): WebSocket[] {
  const sockets: WebSocket[] = [];
  page.on("websocket", (socket) => {
    if (socket.url().includes("/socket.io/")) sockets.push(socket);
  });
  return sockets;
}

const openCount = (sockets: WebSocket[]) =>
  sockets.filter((socket) => !socket.isClosed()).length;

const rows = (page: Page) => page.locator("#champions .champion-container");

test("two players join by invite link and play champion rounds", async ({
  player,
  browser,
  request,
  e2eEnv,
}) => {
  test.slow();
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
  await host.getByRole("button", { name: "Create lobby" }).click();
  await expect(host.getByText("Invite players to start")).toBeVisible();
  await host.getByRole("button", { name: "Show room code" }).click();
  const code = (await host.locator(".vs-code__value").innerText()).replace(
    /\s/g,
    "",
  );
  const link = await host.getByLabel("Invite link").inputValue();
  expect(link).toBe(`${e2eEnv.webUrl}/game/versus/${code}`);

  for (let rounds = 10; rounds > 2; rounds--) {
    await host.getByRole("button", { name: "Fewer rounds" }).click();
  }
  for (const mode of ["Splash", "Ability", "Item", "Legacy item"]) {
    await host.getByRole("button", { name: mode, exact: true }).click();
  }
  await expect(
    host.getByRole("button", { name: "Champion", exact: true }),
  ).toBeDisabled();

  // The guest has never visited, so the app creates a profile and reloads.
  const context = await browser.newContext({ baseURL: e2eEnv.webUrl });
  const network = await installNetworkGuard(context);
  const guest = await context.newPage();
  const guestSockets = versusSockets(guest);
  await guest.goto(link, { waitUntil: "commit" });
  await expect(guest.getByRole("button", { name: "Ready up" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(guest).toHaveURL(`${e2eEnv.webUrl}/game/versus`);

  await guest.getByLabel("Message").fill("good luck");
  await guest.getByRole("button", { name: "Send" }).click();
  await expect(host.getByText("good luck")).toBeVisible();

  await expect(host.getByRole("button", { name: "Start game" })).toBeDisabled();
  await guest.getByRole("button", { name: "Ready up" }).click();
  await host.getByRole("button", { name: "Start game" }).click();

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
  await expect(host.getByRole("heading", { name: "Victory!" })).toBeVisible();
  await expect(
    guest.getByRole("heading", {
      name: `${await nickname(host)} got it first`,
    }),
  ).toBeVisible();

  // Round 2: the guest solves it, which ends the game.
  const second = await answerOf(code, 2);
  await guess(guest, second);
  await expect(guest.getByRole("heading", { name: "Victory!" })).toBeVisible();

  for (const page of [host, guest]) {
    // The last result stays up for 15 s first.
    await expect(page.getByText("Game over · 2 rounds")).toBeVisible({
      timeout: 30_000,
    });
  }

  await host.getByRole("button", { name: "Play again" }).click();
  await expect(guest.getByRole("button", { name: "Ready up" })).toBeVisible();

  await guest.getByRole("button", { name: "Leave" }).click();
  await expect(
    guest.getByRole("button", { name: "Create lobby" }),
  ).toBeVisible();
  await expect(host.getByText("Invite players to start")).toBeVisible();
  // Only the newest: Playwright never reports a reloaded page's socket closed.
  await expect.poll(() => guestSockets.at(-1)?.isClosed()).toBe(true);

  assertNoProductionHits(network);
  await context.close();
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
