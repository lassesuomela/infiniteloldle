import type { BrowserContext, Page, WebSocket } from "@playwright/test";
import { findUserByToken } from "./db";
import { expect, test as base } from "./fixtures";
import { assertNoProductionHits, installNetworkGuard } from "./network";
import type { NetworkLog } from "./network";
import { exactText } from "./play";
import { roundAnswer } from "./versus";

export type Mode = "Champion" | "Splash" | "Ability" | "Item" | "Legacy item";
export type Lobby = { code: string; link: string };

type VersusFixtures = {
  // A blank page in a browser of its own, so another player.
  newGuest: () => Promise<Page>;
};

const MODES: Mode[] = ["Champion", "Splash", "Ability", "Item", "Legacy item"];

export const test = base.extend<VersusFixtures>({
  newGuest: async ({ browser, e2eEnv }, use) => {
    const guests: { context: BrowserContext; network: NetworkLog }[] = [];
    await use(async () => {
      const context = await browser.newContext({ baseURL: e2eEnv.webUrl });
      const network = await installNetworkGuard(context);
      guests.push({ context, network });
      return context.newPage();
    });
    await Promise.all(guests.map(({ context }) => context.close()));
    for (const { network } of guests) assertNoProductionHits(network);
  },
});

export { expect };

export async function createLobby(host: Page): Promise<Lobby> {
  await host.getByRole("link", { name: "Versus", exact: true }).click();
  await host.getByRole("button", { name: "Create lobby" }).click();
  await expect(host.getByText("Invite players to start")).toBeVisible();
  await host.getByRole("button", { name: "Show room code" }).click();
  const shown = await host.locator(".vs-code__value").innerText();
  return {
    code: shown.replace(/\s/g, ""),
    link: await host.getByLabel("Invite link").inputValue(),
  };
}

export async function joinByLink(guest: Page, link: string): Promise<void> {
  // A first visit creates a profile and reloads, which can interrupt a goto that waits for "load".
  await guest.goto(link, { waitUntil: "commit" });
  await expect(guest.getByRole("button", { name: "Ready up" })).toBeVisible({
    timeout: 30_000,
  });
}

export async function setRounds(host: Page, rounds: number): Promise<void> {
  const fewer = host.getByRole("button", { name: "Fewer rounds" });
  const value = host
    .locator(".vs-stepper")
    .filter({ has: fewer })
    .locator("span");
  // The value comes back from the server, so a quick second click would send the old one again.
  for (let now = Number(await value.innerText()); now > rounds; now--) {
    await fewer.click();
    await expect(value).toHaveText(String(now - 1));
  }
  await expect(value).toHaveText(String(rounds));
}

export async function setOnlyMode(host: Page, mode: Mode): Promise<void> {
  const setMode = async (name: Mode, isOn: boolean) => {
    const toggle = host
      .locator(".vs-settings")
      .getByRole("button", { name, exact: true });
    const pressed = String(isOn);
    if ((await toggle.getAttribute("aria-pressed")) !== pressed) {
      await toggle.click();
    }
    await expect(toggle).toHaveAttribute("aria-pressed", pressed);
  };
  // First, since the last mode left can't be turned off.
  await setMode(mode, true);
  for (const other of MODES) {
    if (other !== mode) await setMode(other, false);
  }
}

export async function startGame(host: Page, guests: Page[]): Promise<void> {
  for (const guest of guests) {
    await guest.getByRole("button", { name: "Ready up" }).click();
  }
  await host.getByRole("button", { name: "Start game" }).click();
}

export async function answerOf(code: string, round: number): Promise<string> {
  await expect
    .poll(() => roundAnswer(code, round), { timeout: 30_000 })
    .not.toBeNull();
  return roundAnswer(code, round) ?? "";
}

export async function guess(page: Page, name: string): Promise<void> {
  const input = page.locator("#guess-form").getByRole("combobox");
  await input.click();
  await input.fill(name);
  // Different items can share a name, and only the name is sent.
  await page
    .getByRole("listbox")
    .getByRole("option")
    .filter({ hasText: exactText(name) })
    .first()
    .click();
  await page.getByRole("button", { name: "Guess", exact: true }).click();
}

export async function nickname(page: Page): Promise<string> {
  const token = await page.evaluate(() => localStorage.getItem("token"));
  const user = findUserByToken(token ?? "");
  if (!user) throw new Error("No user row for the player's token");
  return user.nickname;
}

export function versusSockets(page: Page): WebSocket[] {
  const sockets: WebSocket[] = [];
  page.on("websocket", (socket) => {
    if (socket.url().includes("/socket.io/")) sockets.push(socket);
  });
  return sockets;
}

const clickLeave = (page: Page) =>
  page.getByRole("button", { name: "Leave", exact: true }).click();

const expectHub = (page: Page) =>
  expect(page.getByRole("button", { name: "Create lobby" })).toBeVisible();

// From the lobby or the final results, where leaving isn't confirmed.
export async function leaveRoom(page: Page): Promise<void> {
  await clickLeave(page);
  await expectHub(page);
}

export async function leaveGame(page: Page): Promise<void> {
  await clickLeave(page);
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Leave", exact: true })
    .click();
  await expectHub(page);
}
