import { beforeEach, describe, expect, it } from "vitest";
import {
  type ChampionComparison,
  addToAbilityGuessHistory,
  addToChampionGuessHistory,
  addToItemGuessHistory,
  addToOldItemGuessHistory,
  addToSkinGuessHistory,
  clearAbilityHistory,
  clearChampionHistory,
  clearItemHistory,
  clearOldItemHistory,
  clearSkinHistory,
  getAbilityGuessHistory,
  getChampionGuessHistory,
  getItemGuessHistory,
  getLocalStorage,
  getOldItemGuessHistory,
  getSkinGuessHistory,
  setLocalStorage,
  trimChampionGuessHistory,
} from "./history";

type Sample = 1 | 2;

interface HistoryCase {
  game: string;
  key: string;
  get: () => unknown[];
  addSample: (n: Sample) => unknown;
  clear: () => void;
}

const championSample = (n: Sample) => {
  const info = {
    guessedChampion: n === 1 ? "Ahri" : "Zed",
    championKey: n === 1 ? "Ahri" : "Zed",
    resource: n === 1 ? "Mana" : "Energy",
    gender: n === 1 ? 2 : 1,
    position: "Middle",
    rangeType: n === 1 ? "Ranged" : "Melee",
    region: "Ionia",
    releaseYear: n === 1 ? "2011" : "2012",
    genre: n === 1 ? "Mage" : "Assassin",
    damageType: n === 1 ? "Magic" : "Physical",
  };
  const comparison: ChampionComparison = {
    sameResource: n === 1,
    sameGender: n === 1,
    sameReleaseYear: n === 1 ? "=" : "<",
    samePosition: true,
    sameRangeType: n === 1,
    sameRegion: true,
    sameGenre: n === 1,
    sameDamageType: n === 1,
  };
  return [info, comparison] satisfies [object, object];
};

const cases: HistoryCase[] = [
  {
    game: "Champion",
    key: "championGuessHistory",
    get: getChampionGuessHistory,
    addSample: (n) => {
      const guess = championSample(n);
      addToChampionGuessHistory(guess);
      return guess;
    },
    clear: clearChampionHistory,
  },
  {
    game: "Skin",
    key: "skinGuessHistory",
    get: getSkinGuessHistory,
    addSample: (n) => {
      const guess = {
        key: n === 1 ? "Ahri" : "Zed",
        isCorrect: n === 2,
        name: n === 1 ? "Ahri" : "Zed",
      };
      addToSkinGuessHistory(guess);
      return guess;
    },
    clear: clearSkinHistory,
  },
  {
    game: "Item",
    key: "itemGuessHistory",
    get: getItemGuessHistory,
    addSample: (n) => {
      const guess = {
        itemId: n === 1 ? 3031 : 3089,
        name: n === 1 ? "Infinity Edge" : "Rabadon's Deathcap",
        isCorrect: n === 2,
      };
      addToItemGuessHistory(guess);
      return guess;
    },
    clear: clearItemHistory,
  },
  {
    game: "OldItem",
    key: "oldItemGuessHistory",
    get: getOldItemGuessHistory,
    addSample: (n) => {
      const guess = {
        id: n === 1 ? "3159" : "3198",
        name: n === 1 ? "Grez's Spectral Lantern" : "Augment: Death",
        isCorrect: n === 2,
      };
      addToOldItemGuessHistory(guess);
      return guess;
    },
    clear: clearOldItemHistory,
  },
  {
    game: "Ability",
    key: "abilityGuessHistory",
    get: getAbilityGuessHistory,
    addSample: (n) => {
      const guess = {
        key: n === 1 ? "Lux" : "Garen",
        isCorrect: n === 2,
        name: n === 1 ? "Lux" : "Garen",
      };
      addToAbilityGuessHistory(guess);
      return guess;
    },
    clear: clearAbilityHistory,
  },
];

const readStored = (key: string): unknown => {
  const raw = localStorage.getItem(key);
  return raw === null ? null : JSON.parse(raw);
};

describe("guess history", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe.each(cases)("$game", ({ game, key, get, addSample, clear }) => {
    it(`get${game}GuessHistory returns [] when the key is missing`, () => {
      expect(localStorage.getItem(key)).toBeNull();
      expect(get()).toEqual([]);
    });

    it(`addTo${game}GuessHistory appends to the stored list in order`, () => {
      const first = addSample(1);
      const second = addSample(2);

      const stored = readStored(key);
      expect(Array.isArray(stored)).toBe(true);
      expect(stored).toHaveLength(2);
      expect(stored).toEqual([first, second]);
      expect(get()).toEqual([first, second]);
      for (const other of cases.filter((c) => c.key !== key)) {
        expect(localStorage.getItem(other.key)).toBeNull();
      }
    });

    it(`clear${game}History stores an empty list`, () => {
      addSample(1);
      clear();

      expect(localStorage.getItem(key)).toBe("[]");
      expect(get()).toEqual([]);
    });
  });

  it("getLocalStorage returns null for a missing key and parsed JSON otherwise", () => {
    expect(getLocalStorage<string[]>("missing")).toBeNull();

    localStorage.setItem("list", JSON.stringify(["a", "b"]));
    expect(getLocalStorage<string[]>("list")).toEqual(["a", "b"]);

    localStorage.setItem("object", JSON.stringify({ n: 1, ok: true }));
    expect(getLocalStorage<{ n: number; ok: boolean }>("object")).toEqual({
      n: 1,
      ok: true,
    });

    localStorage.setItem("number", "42");
    expect(getLocalStorage<number>("number")).toBe(42);
  });

  it("setLocalStorage removes the key for null and undefined and stores JSON otherwise", () => {
    setLocalStorage("list", ["a", "b"]);
    expect(localStorage.getItem("list")).toBe('["a","b"]');

    setLocalStorage("text", "hello");
    expect(localStorage.getItem("text")).toBe('"hello"');

    setLocalStorage("list", null);
    expect(localStorage.getItem("list")).toBeNull();

    setLocalStorage("text", undefined);
    expect(localStorage.getItem("text")).toBeNull();
    expect(localStorage.length).toBe(0);
  });
});

describe("trimChampionGuessHistory", () => {
  beforeEach(() => {
    localStorage.clear();
    addToChampionGuessHistory(championSample(1));
    addToChampionGuessHistory(championSample(2));
  });

  it("trimChampionGuessHistory keeps only the newest entries when the server count is lower", () => {
    expect(trimChampionGuessHistory(1)).toBe(true);

    expect(getChampionGuessHistory()).toEqual([championSample(2)]);
  });

  it("trimChampionGuessHistory leaves the history unchanged when the server count is equal or higher", () => {
    const before = localStorage.getItem("championGuessHistory");

    expect(trimChampionGuessHistory(2)).toBe(false);
    expect(trimChampionGuessHistory(5)).toBe(false);

    expect(localStorage.getItem("championGuessHistory")).toBe(before);
  });

  it("trimChampionGuessHistory ignores a server count that is not a positive integer", () => {
    const before = localStorage.getItem("championGuessHistory");

    for (const serverGuessCount of [0, -1, 1.5, Number.NaN]) {
      expect(trimChampionGuessHistory(serverGuessCount)).toBe(false);
      expect(localStorage.getItem("championGuessHistory")).toBe(before);
    }
  });

  it("trimChampionGuessHistory does not create the key when there is no history", () => {
    localStorage.clear();

    expect(trimChampionGuessHistory(1)).toBe(false);

    expect(localStorage.getItem("championGuessHistory")).toBeNull();
  });
});
