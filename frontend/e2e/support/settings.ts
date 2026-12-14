import type { Locator, Page } from "@playwright/test";

export type SettingsCall = { authorization: string | undefined; requestBody: unknown; message: string };

export async function openSettings(_page: Page): Promise<Locator> {
  throw new Error("not implemented");
}

export async function changeNicknameInSettings(_page: Page, _nickname: string): Promise<SettingsCall> {
  throw new Error("not implemented");
}
