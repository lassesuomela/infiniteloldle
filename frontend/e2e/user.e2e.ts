import { expect, test } from "./support/fixtures";
import { findUserByToken } from "./support/db";
import { installNetworkGuard } from "./support/network";

test.describe("user creation", () => {
  test("first visit creates a user and stores its token", async ({
    browser,
    e2eEnv,
  }) => {
    const context = await browser.newContext();
    const log = await installNetworkGuard(context);
    const page = await context.newPage();
    let postCount = 0;
    page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        request.url() === `${e2eEnv.apiUrl}/user`
      ) {
        postCount += 1;
      }
    });
    let resolveBody: (body: { status: string; token: string }) => void = () =>
      undefined;
    const created = new Promise<{ status: string; token: string }>(
      (resolve) => {
        resolveBody = resolve;
      },
    );
    await page.route(`${e2eEnv.apiUrl}/user`, async (route) => {
      if (route.request().method() !== "POST") {
        await route.fallback();
        return;
      }
      const response = await route.fetch();
      resolveBody((await response.json()) as { status: string; token: string });
      await route.fulfill({ response });
    });

    await page.goto(e2eEnv.webUrl, { waitUntil: "commit" });
    const body = await created;
    expect(body.status).toBe("success");

    await expect(
      page.getByRole("heading", { name: "Start guessing your champion" }),
    ).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("token")))
      .toBe(body.token);
    expect(postCount).toBe(1);

    const row = findUserByToken(body.token);
    expect(row).not.toBeNull();
    expect(row?.nickname.startsWith("Teemo#")).toBe(true);
    expect(row?.currentChampion).not.toBeNull();
    expect(row?.currentSplashSkinId).not.toBeNull();
    expect(row?.currentAbilityId).not.toBeNull();
    expect(row?.currentItemId).not.toBeNull();
    expect(row?.currentOldItemId).not.toBeNull();
    expect(log.productionHits).toEqual([]);
    await context.close();
  });

  test("reloading keeps the same user", async ({ player, e2eEnv }) => {
    let postCount = 0;
    player.page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        request.url() === `${e2eEnv.apiUrl}/user`
      ) {
        postCount += 1;
      }
    });
    await player.page.reload();
    await expect(
      player.page.getByRole("heading", {
        name: "Start guessing your champion",
      }),
    ).toBeVisible();
    expect(postCount).toBe(0);
    expect(
      await player.page.evaluate(() => localStorage.getItem("token")),
    ).toBe(player.token);
  });

  test("findUserByToken returns null for an unknown token", () => {
    expect(findUserByToken("A".repeat(62) + "==")).toBeNull();
  });

  test("header links open every game", async ({ player }) => {
    const { page } = player;
    const games = [
      {
        link: "Splash",
        heading: "Whose splash art is this?",
        sprite: "#spriteImg",
        src: /^data:image\/webp;base64,.+/,
      },
      {
        link: "Ability",
        heading: "Whose ability is this?",
        sprite: "#abilityImg",
        src: /^data:image\/webp;base64,.+/,
      },
      {
        link: "Item",
        heading: "Which item is this?",
        sprite: "#spriteImg",
        src: /^data:image\/webp;base64,.+/,
      },
      {
        link: "Legacy item",
        heading: "Which legacy item is this?",
        sprite: "#spriteImg",
        src: /^data:image\/webp;base64,.+/,
      },
    ];
    await page.goto("/");
    await page.getByRole("link", { name: "Champions", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Start guessing your champion" }),
    ).toBeVisible();
    for (const game of games) {
      await page.getByRole("link", { name: game.link, exact: true }).click();
      await expect(
        page.getByRole("heading", { name: game.heading }),
      ).toBeVisible();
      await expect(page.locator(game.sprite)).toHaveAttribute("src", game.src);
    }
  });
});
