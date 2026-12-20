import type { Page } from "@playwright/test";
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

const rows = (page: Page) => page.locator("#champions .champion-container");

test("two players join by invite link and play champion rounds", async ({
  player,
  browser,
  request,
  e2eEnv,
}) => {
  test.slow();
  const host = player.page;
  await host.getByRole("link", { name: "Versus", exact: true }).click();
  await host.getByRole("button", { name: "Create lobby" }).click();
  await expect(host.getByText("Invite players to start")).toBeVisible();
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
    await expect(page.getByText("Game over · 2 rounds")).toBeVisible({
      timeout: 15_000,
    });
  }

  await host.getByRole("button", { name: "Play again" }).click();
  await expect(guest.getByRole("button", { name: "Ready up" })).toBeVisible();

  await guest.getByRole("button", { name: "Leave" }).click();
  await expect(
    guest.getByRole("button", { name: "Create lobby" }),
  ).toBeVisible();
  await expect(host.getByText("Invite players to start")).toBeVisible();

  assertNoProductionHits(network);
  await context.close();
});
