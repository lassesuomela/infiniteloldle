import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, waitForApi } from "./support/fixtures";
import { querySql } from "./support/db";
import { resolveE2EEnv } from "./support/env";
import { assertNoProductionHits, installNetworkGuard } from "./support/network";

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
    const allowed = ["cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com"];
    const wronglyBlocked = network.blocked.filter((url) =>
      allowed.includes(new URL(url).hostname),
    );
    expect(wronglyBlocked).toEqual([]);
  });

  test("requests from the app's own origin are not proxied through Playwright", async ({
    page,
  }) => {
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
      await page.goto("/", { waitUntil: "load" });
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
});
