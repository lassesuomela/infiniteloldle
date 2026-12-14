import type { APIResponse, Page, Route } from "@playwright/test";
import { resolveE2EEnv } from "./env";
import { userPostRoute } from "./fixtures";
import type { CreatedUser } from "./fixtures";
import { openSettings } from "./settings";

export type DeleteCall = { authorization: string | undefined; message: string };

type DeleteOutcome =
  | { ok: true; authorization: string | undefined; message: string }
  | { ok: false; message: string };

const WAIT_MS = 30_000;

export async function deleteUserInSettings(page: Page): Promise<DeleteCall> {
  const endpoint = "/user";
  const url = `${resolveE2EEnv(process.env).apiUrl}${endpoint}`;
  const { promise: outcome, resolve: report } =
    Promise.withResolvers<DeleteOutcome>();

  // Chromium drops the response body once the page reloads, so it is read in the route handler.
  const handler = async (route: Route): Promise<void> => {
    const request = route.request();
    if (request.method() !== "DELETE") {
      await route.fallback();
      return;
    }
    let response: APIResponse;
    try {
      response = await route.fetch();
    } catch (error) {
      // only the first line: longer messages can carry request headers, which include the token
      const firstLine = String(error).split("\n")[0] ?? "";
      report({
        ok: false,
        message: `DELETE ${endpoint} could not reach the API: ${firstLine}`,
      });
      await route.abort("failed");
      return;
    }
    const text = await response.text();
    let status: unknown;
    let message: unknown;
    try {
      const body: unknown = JSON.parse(text);
      if (typeof body === "object" && body !== null) {
        status = "status" in body ? body.status : undefined;
        message = "message" in body ? body.message : undefined;
      }
    } catch {
      // non-JSON body: status stays undefined and the check below rejects
    }
    if (!response.ok() || status !== "success") {
      report({
        ok: false,
        message: `DELETE ${endpoint} failed: HTTP ${response.status()}, body status ${JSON.stringify(status)}, body ${text.slice(0, 200)}`,
      });
    } else {
      const headers = await request.allHeaders();
      report({
        ok: true,
        authorization: headers["authorization"],
        message: typeof message === "string" ? message : "",
      });
    }
    await route.fulfill({ response });
  };

  await page.route(url, handler);
  try {
    const modal = await openSettings(page);
    const reloaded = page.waitForEvent("domcontentloaded", {
      timeout: WAIT_MS,
    });
    reloaded.catch(() => undefined);
    await modal.getByRole("button", { name: "Delete", exact: true }).click();

    let timer: NodeJS.Timeout | undefined;
    const missing = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new Error(
              `no DELETE ${endpoint} was sent within ${WAIT_MS / 1000}s after the click`,
            ),
          ),
        WAIT_MS,
      );
    });
    let result: DeleteOutcome;
    try {
      result = await Promise.race([outcome, missing]);
    } finally {
      clearTimeout(timer);
    }
    if (!result.ok) {
      throw new Error(result.message);
    }
    await reloaded;
    return { authorization: result.authorization, message: result.message };
  } finally {
    await page.unroute(url, handler);
  }
}

export async function createUserFromSettings(page: Page): Promise<string> {
  const userUrl = `${resolveE2EEnv(process.env).apiUrl}/user`;
  const modal = page.locator("#settingsModal");
  const create = modal.getByRole("button", { name: "Create", exact: true });
  await create.waitFor({ state: "visible" });

  let documentsLoaded = 0;
  const onDocumentLoaded = (): void => {
    documentsLoaded += 1;
  };
  page.on("domcontentloaded", onDocumentLoaded);
  const {
    promise: created,
    resolve,
    reject,
  } = Promise.withResolvers<CreatedUser>();
  await page.route(userUrl, userPostRoute(resolve, reject));
  try {
    await create.click();
    let timer: NodeJS.Timeout | undefined;
    const missing = new Promise<never>((_, rej) => {
      timer = setTimeout(
        () =>
          rej(
            new Error(
              `no POST /user was sent within ${WAIT_MS / 1000}s after the click`,
            ),
          ),
        WAIT_MS,
      );
    });
    let body: CreatedUser;
    try {
      body = await Promise.race([created, missing]);
    } finally {
      clearTimeout(timer);
    }
    if (body.status !== "success" || typeof body.token !== "string") {
      throw new Error(
        `POST /user did not create a user: status ${JSON.stringify(body.status)}`,
      );
    }
    const token = body.token;
    // The "Create" reload, then the one after NewUser() stores the token.
    const deadline = Date.now() + WAIT_MS;
    while (documentsLoaded < 2) {
      if (Date.now() > deadline) {
        throw new Error(
          `expected 2 document loads after Create, saw ${documentsLoaded}`,
        );
      }
      await page.waitForTimeout(100);
    }
    const stored = await page.evaluate(() => localStorage.getItem("token"));
    if (stored !== token) {
      throw new Error(
        "localStorage token does not match the token POST /user returned",
      );
    }
    return token;
  } finally {
    page.off("domcontentloaded", onDocumentLoaded);
    await page.unroute(userUrl);
  }
}
