import { createServer } from "node:http";
import type { RequestListener, Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, userPostRoute, waitForApi } from "./support/fixtures";
import { parseUserRow, querySql } from "./support/db";
import { resolveE2EEnv } from "./support/env";
import { assertNoProductionHits, installNetworkGuard } from "./support/network";
import type { NetworkLog } from "./support/network";
import type { Browser, Page } from "@playwright/test";
import type { CreatedUser } from "./support/fixtures";

const AGENT_DB = { container: "loldle-agent-mysql" };

function listen(server: Server): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve((server.address() as AddressInfo).port);
    });
  });
}

function close(server: Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  });
}

test.describe("querySql SELECT-only guard", () => {
  test("rejects statements that do not start with SELECT", () => {
    expect(() => querySql("DELETE FROM users", AGENT_DB)).toThrow(/SELECT/);
  });

  test("rejects a second statement after a semicolon", () => {
    expect(() => querySql("SELECT 1; DROP TABLE users", AGENT_DB)).toThrow(
      /SELECT/,
    );
  });

  test("rejects the mysql client's \\g statement terminator", () => {
    expect(() => querySql("SELECT 1 \\g SELECT 2", AGENT_DB)).toThrow(/SELECT/);
  });

  test("rejects the mysql client's \\! shell command", () => {
    expect(() => querySql("SELECT 1 \\! true", AGENT_DB)).toThrow(/SELECT/);
  });
});

test.describe("resolveE2EEnv edge cases", () => {
  test("rejects ports that are not 1-65535 integers", () => {
    for (const port of ["abc", "0", "70000"]) {
      expect(() => resolveE2EEnv({ E2E_WEB_PORT: port })).toThrow(
        /E2E_WEB_PORT/,
      );
    }
  });

  test("treats empty values as unset", () => {
    const env = resolveE2EEnv({ E2E_API_URL: "", E2E_WEB_PORT: "" });
    expect(env.apiUrl).toBe("http://127.0.0.1:8082/api");
    expect(env.webPort).toBe(5174);
  });
});

test.describe("assertNoProductionHits", () => {
  test("throws when a production host was requested", () => {
    const url = "https://www.infiniteloldle.com/api/champions";
    expect(() =>
      assertNoProductionHits({ blocked: [url], productionHits: [url] }),
    ).toThrow(/infiniteloldle\.com/);
  });

  test("passes when only other hosts were blocked", () => {
    expect(() =>
      assertNoProductionHits({
        blocked: ["https://o1.ingest.us.sentry.io/x"],
        productionHits: [],
      }),
    ).not.toThrow();
  });
});

test.describe("waitForApi", () => {
  test("rejects with the agent-stack hint once the timeout passes", async () => {
    test.setTimeout(90_000);
    const started = Date.now();
    await expect(waitForApi("http://127.0.0.1:1/api", 1_500)).rejects.toThrow(
      /agent-stack\.sh e2e/,
    );
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});

test.describe("network guard behaviour", () => {
  test("the CDN allow-list is passed through, not blocked", async ({
    page,
    network,
  }) => {
    await page.goto("/", { waitUntil: "load" });
    const allowed = [
      "cdn.jsdelivr.net",
      "fonts.googleapis.com",
      "fonts.gstatic.com",
    ];
    const wronglyBlocked = network.blocked.filter((url) =>
      allowed.includes(new URL(url).hostname),
    );
    expect(wronglyBlocked).toEqual([]);
  });

  test("requests from the app's own origin are not proxied through Playwright", async ({
    player,
  }) => {
    const { page } = player;
    let finishedNormally = false;
    let closedEarly = false;
    const server = createServer((req, res) => {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.on("close", () => {
        if (res.writableEnded) {
          finishedNormally = true;
        } else {
          closedEarly = true;
        }
      });
      setTimeout(() => {
        if (!res.destroyed) {
          res.end("ok");
        }
      }, 1_500);
    });
    const port = await listen(server);
    try {
      await page.evaluate(async (target: string) => {
        const controller = new AbortController();
        setTimeout(() => controller.abort(), 200);
        try {
          await fetch(target, { signal: controller.signal });
        } catch {
          return;
        }
      }, `http://127.0.0.1:${port}/slow`);
      await page.waitForTimeout(2_500);
    } finally {
      await close(server);
    }
    expect(closedEarly, "Chromium cancelled its own request").toBe(true);
    expect(finishedNormally, "a proxy kept the request alive").toBe(false);
  });

  test("a loopback redirect to another host is followed by the browser and blocked", async ({
    browser,
  }) => {
    const target = "https://redirect-target.invalid/x";
    const server = createServer((_req, res) => {
      res.writeHead(302, {
        Location: target,
        "Access-Control-Allow-Origin": "*",
      });
      res.end();
    });
    const port = await listen(server);
    const context = await browser.newContext();
    try {
      const log = await installNetworkGuard(context);
      const page = await context.newPage();
      await page.goto("about:blank");
      await page.evaluate(async (url: string) => {
        try {
          await fetch(url);
        } catch {
          return;
        }
      }, `http://127.0.0.1:${port}/redirect`);
      expect(log.blocked).toContain(target);
    } finally {
      await context.close();
      await close(server);
    }
  });

  test("an opaque-origin fetch to a server that is down fails and records nothing", async ({
    browser,
  }) => {
    const closed = createServer();
    const port = await listen(closed);
    await close(closed);
    const context = await browser.newContext();
    try {
      const log = await installNetworkGuard(context);
      const page = await context.newPage();
      await page.goto("about:blank");
      const fetchFailed = await page.evaluate(async (url: string) => {
        try {
          await fetch(url);
          return false;
        } catch {
          return true;
        }
      }, `http://127.0.0.1:${port}/x`);
      expect(fetchFailed).toBe(true);
      expect(log.blocked).toEqual([]);
      expect(log.productionHits).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test("a redirect with an unparsable Location is recorded and aborted", async ({
    browser,
  }) => {
    const hits: string[] = [];
    const server = createServer((req, res) => {
      hits.push(req.url ?? "");
      res.writeHead(302, {
        Location: "http://[",
        "Access-Control-Allow-Origin": "*",
      });
      res.end();
    });
    const port = await listen(server);
    const context = await browser.newContext();
    try {
      const log = await installNetworkGuard(context);
      const page = await context.newPage();
      await page.goto("about:blank");
      const fetchFailed = await page.evaluate(async (url: string) => {
        try {
          await fetch(url, { redirect: "manual" });
          return false;
        } catch {
          return true;
        }
      }, `http://127.0.0.1:${port}/bad`);
      expect(fetchFailed).toBe(true);
      expect(log.blocked).toEqual(["http://["]);
      expect(log.productionHits).toEqual([]);
      expect(hits).toEqual(["/bad"]);
    } finally {
      await context.close();
      await close(server);
    }
  });
});

test.describe("browser-followed redirect hops", () => {
  async function withLoopbackPage(
    browser: Browser,
    handler: RequestListener,
    run: (page: Page, log: NetworkLog, port: number) => Promise<void>,
  ): Promise<void> {
    const server = createServer(handler);
    const port = await listen(server);
    const context = await browser.newContext();
    try {
      const log = await installNetworkGuard(context);
      const page = await context.newPage();
      await page.goto(`http://127.0.0.1:${port}/`);
      await run(page, log, port);
    } finally {
      await context.close();
      await close(server);
    }
  }

  // Flaky: in a few percent of runs Chromium reports no redirect hop, only the first request failing with the target's
  // DNS error, so the guard has nothing to record.
  test.fixme("a redirect from the app's own origin to another host is recorded as blocked", async ({
    browser,
  }) => {
    const target = "http://redirect-target.invalid/x";
    await withLoopbackPage(
      browser,
      (req, res) => {
        if (req.url === "/off") {
          res.writeHead(302, {
            Location: target,
            "Access-Control-Allow-Origin": "*",
          });
        } else {
          res.writeHead(200, { "Content-Type": "text/html" });
        }
        res.end("<html></html>");
      },
      async (page, log, port) => {
        await page.evaluate(async (url: string) => {
          try {
            await fetch(url);
          } catch {
            return;
          }
        }, `http://127.0.0.1:${port}/off`);
        expect(log.blocked).toContain(target);
      },
    );
  });

  test("a redirect to another path on the same loopback server is followed and not recorded", async ({
    browser,
  }) => {
    await withLoopbackPage(
      browser,
      (req, res) => {
        if (req.url === "/same") {
          res.writeHead(302, { Location: "/ok" });
          res.end();
        } else if (req.url === "/ok") {
          res.writeHead(200, { "Content-Type": "text/plain" });
          res.end("ok");
        } else {
          res.writeHead(200, { "Content-Type": "text/html" });
          res.end("<html></html>");
        }
      },
      async (page, log, port) => {
        const status = await page.evaluate(async (url: string) => {
          const response = await fetch(url);
          return response.status;
        }, `http://127.0.0.1:${port}/same`);
        expect(status).toBe(200);
        expect(
          log.blocked.filter((url) => new URL(url).hostname === "127.0.0.1"),
        ).toEqual([]);
      },
    );
  });
});

test.describe("allowed redirects from an opaque origin", () => {
  test("a loopback 3xx is returned to the page unchanged and not followed by the proxy", async ({
    browser,
  }) => {
    const hits: string[] = [];
    const server = createServer((req, res) => {
      hits.push(req.url ?? "");
      if (req.url === "/redir") {
        res.writeHead(302, {
          Location: "/target",
          "Access-Control-Allow-Origin": "*",
        });
        res.end();
      } else {
        res.writeHead(200, {
          "Content-Type": "text/plain",
          "Access-Control-Allow-Origin": "*",
        });
        res.end("target");
      }
    });
    const port = await listen(server);
    const context = await browser.newContext();
    try {
      const log = await installNetworkGuard(context);
      const page = await context.newPage();
      await page.goto("about:blank");
      const result = await page.evaluate(async (url: string) => {
        try {
          const response = await fetch(url, { redirect: "manual" });
          return { type: response.type, failed: false };
        } catch {
          return { type: "error", failed: true };
        }
      }, `http://127.0.0.1:${port}/redir`);
      expect(hits).not.toContain("/target");
      expect(result).toEqual({ type: "opaqueredirect", failed: false });
      expect(hits).toEqual(["/redir"]);
      expect(log.blocked).toEqual([]);
    } finally {
      await context.close();
      await close(server);
    }
  });
});

test.describe("parseUserRow", () => {
  test("throws when currentChampion is NULL", () => {
    expect(() =>
      parseUserRow(["1", "Teemo#1", "NULL", "NULL", "NULL", "NULL", "NULL"]),
    ).toThrow(/currentChampion is NULL/);
  });

  test("maps NULL in the nullable columns to null and keeps currentChampion a number", () => {
    const row = parseUserRow([
      "7",
      "Teemo#1",
      "42",
      "NULL",
      "NULL",
      "NULL",
      "NULL",
    ]);
    expect(row).toEqual({
      id: 7,
      nickname: "Teemo#1",
      currentChampion: 42,
      currentSplashSkinId: null,
      currentAbilityId: null,
      currentItemId: null,
      currentOldItemId: null,
    });
  });

  test("maps present values to numbers", () => {
    const row = parseUserRow(["7", "Teemo#1", "42", "1", "2", "3", "4"]);
    expect(row.currentSplashSkinId).toBe(1);
    expect(row.currentAbilityId).toBe(2);
    expect(row.currentItemId).toBe(3);
    expect(row.currentOldItemId).toBe(4);
  });
});

test.describe("player fixture POST /user failure", () => {
  test("a non-JSON response rejects created and aborts the page's request", async ({
    browser,
  }) => {
    const server = createServer((_req, res) => {
      res.writeHead(429, {
        "Content-Type": "text/html",
        "Access-Control-Allow-Origin": "*",
      });
      res.end("<html>Too many requests</html>");
    });
    const port = await listen(server);
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      const userUrl = `http://127.0.0.1:${port}/user`;
      const {
        promise: created,
        resolve,
        reject,
      } = Promise.withResolvers<CreatedUser>();
      await page.route(userUrl, userPostRoute(resolve, reject));
      const rejection = expect(created).rejects.toThrow(
        /did not return a JSON body/,
      );
      await page.goto("about:blank");
      const pageFetchFailed = await page.evaluate(async (url: string) => {
        try {
          await fetch(url, { method: "POST" });
          return false;
        } catch {
          return true;
        }
      }, userUrl);
      await rejection;
      expect(pageFetchFailed).toBe(true);
    } finally {
      await context.close();
      await close(server);
    }
  });
});
