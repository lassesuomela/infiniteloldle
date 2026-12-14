import type { Page } from "@playwright/test";

export type DeleteCall = { authorization: string | undefined; message: string };

export async function deleteUserInSettings(_page: Page): Promise<DeleteCall> {
  throw new Error("not implemented");
}

export async function createUserFromSettings(_page: Page): Promise<string> {
  throw new Error("not implemented");
}
