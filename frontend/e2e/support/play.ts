import type { APIRequestContext, APIResponse, Page } from "@playwright/test";
import { resolveE2EEnv } from "./env";

export type GuessPath =
  "/guess" | "/splash" | "/ability" | "/item" | "/oldItem";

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

type ListPath = "/champions" | "/items" | "/oldItems";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function exactText(text: string): RegExp {
  return new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

// A 429 or an HTML error page would otherwise surface as a bare SyntaxError from .json().
async function successJson(
  response: APIResponse,
  label: string,
): Promise<unknown> {
  const text = await response.text();
  if (!response.ok()) {
    throw new Error(
      `${label} returned HTTP ${response.status()} (${response.url()}): ${text.slice(0, 200)}`,
    );
  }
  return parseJson(text);
}

function toGuessResult(body: unknown, path: GuessPath): GuessResult {
  if (
    isRecord(body) &&
    (body["status"] === "success" || body["status"] === "error") &&
    typeof body["correctGuess"] === "boolean" &&
    typeof body["guessCount"] === "number"
  ) {
    return {
      status: body["status"],
      correctGuess: body["correctGuess"],
      guessCount: body["guessCount"],
    };
  }
  throw new Error(
    `POST /api${path} returned an unexpected body: ${JSON.stringify(body)}`,
  );
}

export async function guess(
  page: Page,
  name: string,
  path: GuessPath,
): Promise<GuessResult> {
  const guessUrl = `${resolveE2EEnv(process.env).apiUrl}${path}`;
  const form = page.locator("#guess-form");
  const input = form.getByRole("combobox");

  await input.click();
  await input.fill(name);
  // The option's accessible name includes the icon's alt text, and the filter is prefix-based ("Vi" also lists Viego).
  await page
    .getByRole("listbox")
    .getByRole("option")
    .filter({ hasText: exactText(name) })
    .click();

  const response = page.waitForResponse(
    (candidate) =>
      candidate.url() === guessUrl && candidate.request().method() === "POST",
  );
  await form.getByRole("button", { name: "Guess", exact: true }).click();
  return toGuessResult(parseJson(await (await response).text()), path);
}

function listNames(body: unknown, listPath: ListPath): string[] {
  const listKey = listPath === "/champions" ? "champions" : "items";
  const entries =
    isRecord(body) && body["status"] === "success" ? body[listKey] : undefined;
  if (!Array.isArray(entries)) {
    throw new Error(
      `GET /api${listPath} returned an unexpected body: ${JSON.stringify(body)}`,
    );
  }
  const names: string[] = [];
  for (const entry of entries) {
    // The champion select leaves out entries without a name or an icon, so they cannot be guessed.
    if (
      isRecord(entry) &&
      typeof entry["value"] === "string" &&
      entry["image"] !== null
    ) {
      names.push(entry["value"]);
    }
  }
  return [...new Set(names)];
}

export async function wrongNames(
  request: APIRequestContext,
  apiUrl: string,
  listPath: ListPath,
  answer: string,
  count: number,
): Promise<string[]> {
  const response = await request.get(`${apiUrl}${listPath}`);
  const excluded = answer.toLowerCase();
  const body = await successJson(response, `GET /api${listPath}`);
  const candidates = listNames(body, listPath).filter(
    (name) => name.toLowerCase() !== excluded,
  );
  if (candidates.length < count) {
    throw new Error(
      `GET /api${listPath} has ${candidates.length} names other than the answer, but ${count} are needed`,
    );
  }
  return candidates.slice(0, count);
}

function threshold(
  clue: Record<string, unknown>,
  game: string,
  key: string,
): number {
  const config = clue[game];
  const value = isRecord(config) ? config[key] : undefined;
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new Error(`GET /api/config has no integer clue.${game}.${key}`);
  }
  return value;
}

export async function clueThresholds(
  request: APIRequestContext,
  apiUrl: string,
): Promise<ClueThresholds> {
  const body = await successJson(
    await request.get(`${apiUrl}/config`),
    "GET /api/config",
  );
  const config =
    isRecord(body) && body["status"] === "success" ? body["config"] : undefined;
  const clue = isRecord(config) ? config["clue"] : undefined;
  if (!isRecord(clue)) {
    throw new Error(
      `GET /api/config returned an unexpected body: ${JSON.stringify(body)}`,
    );
  }
  return {
    champion: {
      abilityClueThreshold: threshold(clue, "champion", "abilityClueThreshold"),
      splashClueThreshold: threshold(clue, "champion", "splashClueThreshold"),
    },
    splash: {
      abilityClueThreshold: threshold(clue, "splash", "abilityClueThreshold"),
    },
    ability: {
      splashClueThreshold: threshold(clue, "ability", "splashClueThreshold"),
    },
  };
}

export async function storedHistory(
  page: Page,
  key: string,
): Promise<unknown[]> {
  const raw = await page.evaluate(
    (storageKey) => localStorage.getItem(storageKey),
    key,
  );
  if (raw === null) {
    return [];
  }
  const parsed = parseJson(raw);
  if (!Array.isArray(parsed)) {
    throw new Error(`localStorage ${key} is not an array: ${raw}`);
  }
  return parsed;
}
