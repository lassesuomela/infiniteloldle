import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import { findUserByToken } from "./support/db";
import type { UserRow } from "./support/db";
import { changeNicknameInSettings, openSettings } from "./support/settings";
import type { SettingsCall } from "./support/settings";

const UNKNOWN_TOKEN = `${"A".repeat(62)}==`;
const LOADEND_ATTRIBUTE = "e2eNicknameLoadend";
// react-bootstrap puts the id on .modal-dialog. Its .modal parent drops "show" as soon as a close starts,
// while the fading dialog still counts as visible.
const OPEN_SETTINGS = ".modal.show > #settingsModal";

function newNickname(): string {
  return `e2e-${randomUUID().slice(0, 8)}`;
}

function userRow(token: string): UserRow {
  const row = findUserByToken(token);
  if (row === null) {
    throw new Error("no users row for the test player's token");
  }
  return row;
}

function countRequests(page: Page, method: string, url: string): () => number {
  let count = 0;
  page.on("request", (request) => {
    if (request.method() === method && request.url() === url) {
      count += 1;
    }
  });
  return () => count;
}

// Playwright sees the response before the page's axios `.then` runs. The listener is added after axios's own
// onloadend, so once this counter moves, the app has already handled the response.
async function countHandledXhr(
  page: Page,
  url: string,
): Promise<() => Promise<number>> {
  await page.evaluate(
    ({ target, attribute }) => {
      const root = document.documentElement;
      root.dataset[attribute] = "0";
      const send = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.send = function (
        this: XMLHttpRequest,
        body?: Document | XMLHttpRequestBodyInit | null,
      ): void {
        this.addEventListener("loadend", () => {
          if (this.responseURL === target) {
            root.dataset[attribute] = String(
              Number(root.dataset[attribute] ?? "0") + 1,
            );
          }
        });
        send.call(this, body);
      };
    },
    { target: url, attribute: LOADEND_ATTRIBUTE },
  );
  return () =>
    page.evaluate(
      (attribute) => Number(document.documentElement.dataset[attribute] ?? "0"),
      LOADEND_ATTRIBUTE,
    );
}

async function rejection(action: Promise<SettingsCall>): Promise<string> {
  try {
    await action;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("changeNicknameInSettings resolved although the PUT failed");
}

test.describe("settings: nickname", () => {
  test("changing the nickname in Settings updates the user and closes the modal", async ({
    player,
    e2eEnv,
  }) => {
    const { page, token } = player;
    const before = userRow(token);
    const userPosts = countRequests(page, "POST", `${e2eEnv.apiUrl}/user`);
    const nick = newNickname();

    const call = await changeNicknameInSettings(page, nick);

    expect(call).toEqual({
      authorization: `Bearer ${token}`,
      requestBody: { nickname: nick },
      message: "Nickname updated",
    });
    await expect(page.locator("#settingsModal")).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem("token"))).toBe(
      token,
    );
    expect(userPosts()).toBe(0);
    const after = userRow(token);
    expect(after.nickname).toBe(nick);
    expect({ ...after, nickname: before.nickname }).toEqual(before);
  });

  test("Save with an empty nickname sends nothing and keeps Settings open", async ({
    player,
    e2eEnv,
  }) => {
    const { page, token } = player;
    const nicknamePuts = countRequests(
      page,
      "PUT",
      `${e2eEnv.apiUrl}/user/nickname`,
    );
    const nick = newNickname();

    const modal = await openSettings(page);
    await modal
      .locator("form")
      .getByRole("button", { name: "Save", exact: true })
      .click();

    await expect(page.locator(OPEN_SETTINGS)).toHaveCount(1);
    await expect(modal.locator("#nickname")).toHaveValue("");

    await changeNicknameInSettings(page, nick);

    expect(nicknamePuts()).toBe(1);
    expect(userRow(token).nickname).toBe(nick);
  });

  test("a nickname longer than 30 characters is cut to 30 by the input", async ({
    player,
  }) => {
    const { page, token } = player;
    const long = `e2e-${randomUUID().replaceAll("-", "").slice(0, 31)}`;
    const expected = long.slice(0, 30);
    expect(long).toHaveLength(35);

    const call = await changeNicknameInSettings(page, long);

    expect(call.requestBody).toEqual({ nickname: expected });
    expect(userRow(token).nickname).toBe(expected);
  });

  test("changeNicknameInSettings rejects for an unknown token and leaves Settings open", async ({
    player,
    e2eEnv,
  }) => {
    const { page, token } = player;
    const url = `${e2eEnv.apiUrl}/user/nickname`;
    const nicknamePuts = countRequests(page, "PUT", url);
    const handled = await countHandledXhr(page, url);
    await page.evaluate(
      (unknown) => localStorage.setItem("token", unknown),
      UNKNOWN_TOKEN,
    );

    const message = await rejection(
      changeNicknameInSettings(page, newNickname()),
    );

    expect(message).toContain("PUT /user/nickname");
    expect(message).toContain('"error"');
    expect(message).toContain("No user was found with that token");
    expect(message).not.toContain(UNKNOWN_TOKEN);
    await expect.poll(handled).toBe(1);
    await expect(page.locator("#settingsModal")).toBeVisible();
    await expect(page.locator(OPEN_SETTINGS)).toHaveCount(1);
    expect(nicknamePuts()).toBe(1);
    expect(userRow(token).nickname).toMatch(/^Teemo#/);
  });
});
