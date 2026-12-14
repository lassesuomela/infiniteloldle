import type { APIRequestContext, Page } from "@playwright/test";

export type GuessPath = "/guess" | "/splash" | "/ability" | "/item" | "/oldItem";

export type GuessResult = {
  status: "success" | "error";
  correctGuess: boolean;
  guessCount: number;
};

export type ClueThresholds = {
  champion: { abilityClueThreshold: number; splashClueThreshold: number };
  splash: { abilityClueThreshold: number };
  ability: { splashClueThreshold: number };
};

export async function guess(page: Page, name: string, path: GuessPath): Promise<GuessResult> {
  throw new Error("not implemented");
}

export async function wrongNames(
  request: APIRequestContext,
  apiUrl: string,
  listPath: "/champions" | "/items" | "/oldItems",
  answer: string,
  count: number,
): Promise<string[]> {
  throw new Error("not implemented");
}

export async function clueThresholds(
  request: APIRequestContext,
  apiUrl: string,
): Promise<ClueThresholds> {
  throw new Error("not implemented");
}

export async function storedHistory(page: Page, key: string): Promise<unknown[]> {
  throw new Error("not implemented");
}
