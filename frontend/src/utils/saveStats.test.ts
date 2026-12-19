import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  initValues,
  saveFirstTries,
  saveGamesPlayed,
  saveScore,
  saveStats,
  saveTries,
} from "./saveStats";

const TODAY = "2026-12-12";
const YESTERDAY = "2026-12-11";

const STATS_KEYS = [
  "scorePerDay",
  "firstTriesPerDay",
  "triesPerDay",
  "gamesPlayed",
];

const read = (key: string): unknown => {
  const raw = localStorage.getItem(key);
  return raw === null ? null : JSON.parse(raw);
};

const store = (key: string, value: Record<string, { value: number }>) =>
  localStorage.setItem(key, JSON.stringify(value));

describe("saveStats", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-12T12:00:00Z"));
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("initValues seeds each stats key with today's zero entry and keeps older days", () => {
    store("scorePerDay", { [YESTERDAY]: { value: 40 } });
    store("firstTriesPerDay", { [TODAY]: { value: 3 } });

    initValues();

    expect(read("scorePerDay")).toEqual({
      [YESTERDAY]: { value: 40 },
      [TODAY]: { value: 0 },
    });
    expect(read("firstTriesPerDay")).toEqual({ [TODAY]: { value: 3 } });
    expect(read("triesPerDay")).toEqual({ [TODAY]: { value: 0 } });
    expect(read("gamesPlayed")).toEqual({ [TODAY]: { value: 0 } });
  });

  it("initValues on an empty localStorage seeds all four keys", () => {
    initValues();

    for (const key of STATS_KEYS) {
      expect(read(key)).toEqual({ [TODAY]: { value: 0 } });
    }
  });

  it("saveStats stores the given data when the key exists and seeds value 1 otherwise", () => {
    saveStats("triesPerDay", { [TODAY]: { value: 9 } });
    expect(read("triesPerDay")).toEqual({ [TODAY]: { value: 1 } });

    saveStats("triesPerDay", { [YESTERDAY]: { value: 9 } });
    expect(read("triesPerDay")).toEqual({ [YESTERDAY]: { value: 9 } });
  });

  it("saveTries adds to today's value or starts today at the given tries", () => {
    store("triesPerDay", { [YESTERDAY]: { value: 7 } });

    saveTries(3);
    expect(read("triesPerDay")).toEqual({
      [YESTERDAY]: { value: 7 },
      [TODAY]: { value: 3 },
    });

    saveTries(2);
    expect(read("triesPerDay")).toEqual({
      [YESTERDAY]: { value: 7 },
      [TODAY]: { value: 5 },
    });
  });

  it("saveTries on a missing key stores value 1", () => {
    saveTries(4);

    expect(read("triesPerDay")).toEqual({ [TODAY]: { value: 1 } });
  });

  it("saveFirstTries increments today's value or starts at 1", () => {
    saveFirstTries();
    expect(read("firstTriesPerDay")).toEqual({ [TODAY]: { value: 1 } });

    saveFirstTries();
    expect(read("firstTriesPerDay")).toEqual({ [TODAY]: { value: 2 } });

    localStorage.clear();
    store("firstTriesPerDay", { [YESTERDAY]: { value: 5 } });
    saveFirstTries();
    expect(read("firstTriesPerDay")).toEqual({
      [YESTERDAY]: { value: 5 },
      [TODAY]: { value: 1 },
    });
  });

  it("saveScore overwrites today's value", () => {
    store("scorePerDay", {
      [YESTERDAY]: { value: 10 },
      [TODAY]: { value: 20 },
    });

    saveScore(55);
    expect(read("scorePerDay")).toEqual({
      [YESTERDAY]: { value: 10 },
      [TODAY]: { value: 55 },
    });

    saveScore(12);
    expect(read("scorePerDay")).toEqual({
      [YESTERDAY]: { value: 10 },
      [TODAY]: { value: 12 },
    });
  });

  it("saveScore on a missing key stores value 1", () => {
    saveScore(55);

    expect(read("scorePerDay")).toEqual({ [TODAY]: { value: 1 } });
  });

  it("saveGamesPlayed increments today's value and sets 0 when today is missing", () => {
    store("gamesPlayed", { [YESTERDAY]: { value: 4 }, [TODAY]: { value: 2 } });
    saveGamesPlayed();
    expect(read("gamesPlayed")).toEqual({
      [YESTERDAY]: { value: 4 },
      [TODAY]: { value: 3 },
    });

    localStorage.clear();
    store("gamesPlayed", { [YESTERDAY]: { value: 4 } });
    saveGamesPlayed();
    expect(read("gamesPlayed")).toEqual({
      [YESTERDAY]: { value: 4 },
      [TODAY]: { value: 0 },
    });

    localStorage.clear();
    saveGamesPlayed();
    expect(read("gamesPlayed")).toEqual({ [TODAY]: { value: 1 } });
  });

  it("saveStats with undefined data on an existing key stores the string 'undefined'", () => {
    store("triesPerDay", { [TODAY]: { value: 2 } });
    saveStats("triesPerDay", undefined);
    expect(localStorage.getItem("triesPerDay")).toBe("undefined");
  });

  it.each([
    ["saveTries", "triesPerDay", () => saveTries(3)],
    ["saveFirstTries", "firstTriesPerDay", () => saveFirstTries()],
    ["saveScore", "scorePerDay", () => saveScore(5)],
    ["saveGamesPlayed", "gamesPlayed", () => saveGamesPlayed()],
  ])(
    "%s with an empty-string value stores the string 'undefined'",
    (_name, key, run) => {
      localStorage.setItem(key, "");
      run();
      expect(localStorage.getItem(key)).toBe("undefined");
    },
  );
});
