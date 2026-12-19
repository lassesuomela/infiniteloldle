import type { Locator, Page } from "@playwright/test";
import { resolveE2EEnv } from "./env";

export type SettingsCall = {
  authorization: string | undefined;
  requestBody: unknown;
  message: string;
};

export async function openSettings(page: Page): Promise<Locator> {
  const modal = page.locator("#settingsModal");
  // #settingsModal stays visible while the dialog fades out, so ".show" decides whether it is open
  if ((await page.locator(".modal.show > #settingsModal").count()) === 0) {
    await modal.waitFor({ state: "hidden" });
    await page.locator('[data-tooltip-content="Settings"]').click();
  }
  await page
    .locator(".modal.show > #settingsModal")
    .waitFor({ state: "visible" });
  return modal;
}

export async function changeNicknameInSettings(
  page: Page,
  nickname: string,
): Promise<SettingsCall> {
  const endpoint = "/user/nickname";
  const url = `${resolveE2EEnv(process.env).apiUrl}${endpoint}`;
  const modal = await openSettings(page);

  // keyboard input, so the browser applies the input's maxLength; fill would bypass it
  const input = modal.locator("#nickname");
  await input.clear();
  await input.pressSequentially(nickname);

  const responsePromise = page.waitForResponse(
    (response) =>
      response.url() === url && response.request().method() === "PUT",
    { timeout: 30_000 },
  );
  await modal
    .locator("form")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  const response = await responsePromise;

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
    throw new Error(
      `PUT ${endpoint} failed: HTTP ${response.status()}, body status ${JSON.stringify(status)}, body ${text.slice(0, 200)}`,
    );
  }

  const request = response.request();
  const headers = await request.allHeaders();
  return {
    authorization: headers["authorization"],
    requestBody: request.postDataJSON(),
    message: typeof message === "string" ? message : "",
  };
}
