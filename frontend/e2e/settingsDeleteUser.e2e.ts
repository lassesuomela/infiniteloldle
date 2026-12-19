import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import { findUserByToken, querySql } from "./support/db";
import type { UserRow } from "./support/db";
import { guess, storedHistory, wrongNames } from "./support/play";
import { currentTargetName } from "./support/targets";
import {
  createUserFromSettings,
  deleteUserInSettings,
} from "./support/account";
import type { DeleteCall } from "./support/account";

const UNKNOWN_TOKEN = `${"A".repeat(62)}==`;
const TOKEN_PATTERN = /^[A-Za-z0-9+/]{62}[A-Za-z0-9+/=]{2}$/;
const HEADING = "Start guessing your champion";
const DELETED_TEXT =
  "Your account has been deleted. Create a new account to continue playing.";
const LOADEND_ATTRIBUTE = "e2eDeleteUserLoadend";
// react-bootstrap puts the id on .modal-dialog. Its .modal parent drops "show" as soon as a close starts,
// while the fading dialog still counts as visible.
const OPEN_SETTINGS = ".modal.show > #settingsModal";

function userRow(token: string): UserRow {
  const row = findUserByToken(token);
  if (row === null) {
    throw new Error("no users row for this token");
  }
  return row;
}

function rounds(id: number): number {
  expect(Number.isInteger(id)).toBe(true);
  return Number(
    querySql(`SELECT COUNT(*) FROM GameRound WHERE userId = ${id}`)[0]?.[0],
  );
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

function countDocumentLoads(page: Page): () => number {
  let count = 0;
  page.on("domcontentloaded", () => {
    count += 1;
  });
  return () => count;
}

function localItem(page: Page, key: string): Promise<string | null> {
  return page.evaluate((name) => localStorage.getItem(name), key);
}

// Playwright sees the response before the page's axios `.then` runs. The listener is added after axios's own
// onloadend, so once this counter moves, the app has already handled the response. The method is kept from
// open() because GET /user (token check) and DELETE /user share the URL.
async function countHandledXhr(
  page: Page,
  method: string,
  url: string,
): Promise<() => Promise<number>> {
  await page.evaluate(
    ({ targetMethod, target, attribute }) => {
      const root = document.documentElement;
      root.dataset[attribute] = "0";
      const methods = new WeakMap<XMLHttpRequest, string>();
      const open = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function (
        this: XMLHttpRequest,
        requestMethod: string,
        requestUrl: string | URL,
        async: boolean = true,
        username?: string | null,
        password?: string | null,
      ): void {
        methods.set(this, requestMethod.toUpperCase());
        open.call(this, requestMethod, requestUrl, async, username, password);
      };
      const send = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.send = function (
        this: XMLHttpRequest,
        body?: Document | XMLHttpRequestBodyInit | null,
      ): void {
        this.addEventListener("loadend", () => {
          if (
            methods.get(this) === targetMethod &&
            this.responseURL === target
          ) {
            root.dataset[attribute] = String(
              Number(root.dataset[attribute] ?? "0") + 1,
            );
          }
        });
        send.call(this, body);
      };
    },
    { targetMethod: method, target: url, attribute: LOADEND_ATTRIBUTE },
  );
  return () =>
    page.evaluate(
      (attribute) => Number(document.documentElement.dataset[attribute] ?? "0"),
      LOADEND_ATTRIBUTE,
    );
}

async function rejection(action: Promise<DeleteCall>): Promise<string> {
  try {
    await action;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("deleteUserInSettings resolved although the DELETE failed");
}

async function expectDeletedSettings(page: Page): Promise<void> {
  await expect(page.locator(OPEN_SETTINGS)).toHaveCount(1);
  const modal = page.locator("#settingsModal");
  await expect(modal).toBeVisible();
  await expect(modal).toContainText(DELETED_TEXT);
  await expect(
    modal.getByRole("button", { name: "Create", exact: true }),
  ).toBeVisible();
  await expect(
    modal.getByRole("button", { name: "Delete", exact: true }),
  ).toHaveCount(0);
  await expect(modal.locator("#nickname")).toHaveCount(0);
}

test.describe("settings: delete user", () => {
  test("deleting the user in Settings removes it from the DB and clears local data", async ({
    player,
    request,
    e2eEnv,
  }) => {
    const { page, token } = player;
    await expect(
      page.getByRole("heading", { name: HEADING, exact: true }),
    ).toBeVisible();
    const answer = currentTargetName(token, "champion");
    const [wrong] = await wrongNames(
      request,
      e2eEnv.apiUrl,
      "/champions",
      answer,
      1,
    );
    if (wrong === undefined) {
      throw new Error("wrongNames returned no champion name");
    }
    expect(await guess(page, wrong, "/guess")).toMatchObject({
      status: "success",
      correctGuess: false,
    });
    expect(await storedHistory(page, "championGuessHistory")).toHaveLength(1);
    const user = userRow(token);
    expect(rounds(user.id)).toBeGreaterThanOrEqual(1);
    const documentLoads = countDocumentLoads(page);

    const call = await deleteUserInSettings(page);

    expect(call).toEqual({
      authorization: `Bearer ${token}`,
      message: "Account deleted",
    });
    expect(documentLoads()).toBe(1);
    expect(await localItem(page, "token")).toBeNull();
    expect(await localItem(page, "championGuessHistory")).toBeNull();
    expect(await localItem(page, "userDeleted")).toBe("true");
    await expectDeletedSettings(page);
    expect(findUserByToken(token)).toBeNull();
    expect(rounds(user.id)).toBe(0);
  });

  test("after a delete, a reload creates no user and Create in Settings makes a new one", async ({
    player,
    e2eEnv,
  }) => {
    const { page, token } = player;
    const userPosts = countRequests(page, "POST", `${e2eEnv.apiUrl}/user`);

    await deleteUserInSettings(page);
    await page.reload();

    await expectDeletedSettings(page);
    expect(await localItem(page, "token")).toBeNull();

    const newToken = await createUserFromSettings(page);

    expect(newToken).toMatch(TOKEN_PATTERN);
    expect(newToken).not.toBe(token);
    expect(await localItem(page, "token")).toBe(newToken);
    expect(await localItem(page, "userDeleted")).toBeNull();
    expect(await localItem(page, "createNewUser")).toBeNull();
    const created = userRow(newToken);
    expect(created.nickname).toMatch(/^Teemo#/);
    expect(created.currentChampion).not.toBeNull();
    expect(created.currentSplashSkinId).not.toBeNull();
    expect(created.currentAbilityId).not.toBeNull();
    expect(created.currentItemId).not.toBeNull();
    expect(created.currentOldItemId).not.toBeNull();
    expect(findUserByToken(token)).toBeNull();
    expect(userPosts()).toBe(1);
    await expect(
      page.getByRole("heading", { name: HEADING, exact: true }),
    ).toBeVisible();
    await expect(page.locator("#settingsModal")).toBeHidden();
  });

  test("deleteUserInSettings rejects for an unknown token with no reload and the token kept", async ({
    player,
    e2eEnv,
  }) => {
    const { page, token } = player;
    const url = `${e2eEnv.apiUrl}/user`;
    const documentLoads = countDocumentLoads(page);
    const userDeletes = countRequests(page, "DELETE", url);
    const handled = await countHandledXhr(page, "DELETE", url);
    await page.evaluate(
      (unknown) => localStorage.setItem("token", unknown),
      UNKNOWN_TOKEN,
    );

    const message = await rejection(deleteUserInSettings(page));

    expect(message).toContain("DELETE /user");
    expect(message).toContain('"error"');
    expect(message).toContain("No user was found with that token");
    expect(message).not.toContain(UNKNOWN_TOKEN);
    await expect.poll(handled).toBe(1);
    await expect(page.locator(OPEN_SETTINGS)).toHaveCount(1);
    expect(documentLoads()).toBe(0);
    expect(userDeletes()).toBe(1);
    expect(await localItem(page, "token")).toBe(UNKNOWN_TOKEN);
    expect(await localItem(page, "userDeleted")).toBeNull();
    expect(findUserByToken(token)).not.toBeNull();
  });
});
