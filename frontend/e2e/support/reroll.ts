import type { Page } from "@playwright/test";
import type { GuessPath } from "./play";

export type GameMode = "champion" | "splash" | "ability" | "item" | "oldItem";

export type GameInfo = {
  route: string;
  heading: string;
  guessPath: GuessPath;
  listPath: "/champions" | "/items" | "/oldItems";
  rowSelector: string;
  historyKey: string;
  inGameRerollAfter: number;
  settingsButton: string;
};

export function gameInfo(_mode: GameMode): GameInfo {
  throw new Error("not implemented");
}

export function currentAnswer(_token: string, _mode: GameMode): string {
  throw new Error("not implemented");
}

export async function clickInGameReroll(_page: Page, _mode: GameMode): Promise<void> {
  throw new Error("not implemented");
}

export async function rerollFromSettings(_page: Page, _mode: GameMode): Promise<void> {
  throw new Error("not implemented");
}
