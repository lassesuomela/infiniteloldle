import { expect, test } from "./support/fixtures";
import { installNetworkGuard } from "./support/network";

test.describe("network guard", () => {
  test("installNetworkGuard aborts and records non-local requests", async ({
    browser,
    e2eEnv,
  }) => {
    const context = await browser.newContext();
    const log = await installNetworkGuard(context);
    const page = await context.newPage();
    await page.goto("about:blank");

    const tryFetch = (url: string): Promise<number | null> =>
      page.evaluate(async (target: string) => {
        try {
          const response = await fetch(target);
          return response.status;
        } catch {
          return null;
        }
      }, url);

    const productionUrl = "https://www.infiniteloldle.com/api/champions";
    const sentryUrl = "https://o1.ingest.us.sentry.io/x";
    const localUrl = `${e2eEnv.apiUrl}/config`;

    expect(await tryFetch(productionUrl)).toBeNull();
    expect(log.blocked).toContain(productionUrl);
    expect(log.productionHits).toContain(productionUrl);

    expect(await tryFetch(sentryUrl)).toBeNull();
    expect(log.blocked).toContain(sentryUrl);
    expect(log.productionHits).not.toContain(sentryUrl);

    const body = await page.evaluate(async (target: string) => {
      const response = await fetch(target);
      return (await response.json()) as { status: string };
    }, localUrl);
    expect(body.status).toBe("success");
    expect(log.blocked).not.toContain(localUrl);
    expect(log.productionHits).not.toContain(localUrl);

    await context.close();
  });
});
