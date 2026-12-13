import { setTimeout as delay } from "node:timers/promises";
import { test as base, expect } from "@playwright/test";
import type { APIResponse, Page, Route } from "@playwright/test";
import { resolveE2EEnv } from "./env";
import type { E2EEnv } from "./env";
import { assertNoProductionHits, installNetworkGuard } from "./network";
import type { NetworkLog } from "./network";

type TestFixtures = {
  network: NetworkLog;
  player: { page: Page; token: string };
};

type WorkerFixtures = {
  e2eEnv: E2EEnv;
};

export type CreatedUser = { status?: unknown; token?: unknown };

export function userPostRoute(
  _resolve: (body: CreatedUser) => void,
  _reject: (error: Error) => void,
): (route: Route) => Promise<void> {
  throw new Error("not implemented");
}

const API_READY_TIMEOUT_MS = 60_000;
const API_POLL_INTERVAL_MS = 1_000;

async function isApiReady(apiUrl: string, timeoutMs: number): Promise<boolean> {
  try {
    const response = await fetch(`${apiUrl}/champions`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = (await response.json()) as { status?: unknown };
    return body.status === "success";
  } catch {
    return false;
  }
}

export async function waitForApi(
  apiUrl: string,
  timeoutMs: number = API_READY_TIMEOUT_MS,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      break;
    }
    if (await isApiReady(apiUrl, remaining)) {
      return;
    }
    await delay(Math.min(API_POLL_INTERVAL_MS, Math.max(0, deadline - Date.now())));
  }
  throw new Error(
    `The e2e API at ${apiUrl} did not answer within ${timeoutMs / 1000}s. Run the suite with scripts/agent/agent-stack.sh e2e from the repo root.`,
  );
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  e2eEnv: [
    async ({}, use) => {
      const env = resolveE2EEnv(process.env);
      await waitForApi(env.apiUrl);
      await use(env);
    },
    { scope: "worker", timeout: API_READY_TIMEOUT_MS + 10_000 },
  ],
  network: async ({ context }, use) => {
    const log = await installNetworkGuard(context);
    await use(log);
    assertNoProductionHits(log);
  },
  // Depending on `network` puts every test page behind the guard before its first navigation.
  page: async ({ page, network: _network }, use) => {
    await use(page);
  },
  player: async ({ page, e2eEnv }, use) => {
    const userUrl = `${e2eEnv.apiUrl}/user`;
    let documentsLoaded = 0;
    const onDocumentLoaded = (): void => {
      documentsLoaded += 1;
    };
    page.on("domcontentloaded", onDocumentLoaded);

    // The app reloads as soon as the user exists, and Chromium drops the old document's response bodies, so the body
    // is read here before the page gets it.
    let resolveCreated: (body: CreatedUser) => void = () => undefined;
    let rejectCreated: (error: Error) => void = () => undefined;
    const created = new Promise<CreatedUser>((resolve, reject) => {
      resolveCreated = resolve;
      rejectCreated = reject;
    });
    await page.route(userUrl, async (route) => {
      if (route.request().method() !== "POST") {
        await route.fallback();
        return;
      }
      let response: APIResponse;
      try {
        response = await route.fetch();
        resolveCreated((await response.json()) as CreatedUser);
      } catch (error) {
        rejectCreated(new Error(`POST ${userUrl} did not return a JSON body: ${String(error)}`));
        await route.abort("failed");
        return;
      }
      await route.fulfill({ response });
    });

    // NewUser() reloads the page once the token is stored, which can interrupt a goto that waits for "load".
    await page.goto("/", { waitUntil: "commit" });
    const body = await created;
    await page.unroute(userUrl);
    if (body.status !== "success" || typeof body.token !== "string") {
      throw new Error(`POST ${userUrl} did not create a user: ${JSON.stringify(body)}`);
    }
    const token = body.token;
    // The first document plus the one after NewUser()'s reload.
    await expect.poll(() => documentsLoaded).toBeGreaterThanOrEqual(2);
    page.off("domcontentloaded", onDocumentLoaded);
    expect(await page.evaluate(() => localStorage.getItem("token"))).toBe(token);

    await use({ page, token });
  },
});

export { expect };
