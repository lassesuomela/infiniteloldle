import type { ChampionComparison } from "../types/api";

type ChampionResult = {
  key: string;
  isCorrect: boolean;
  name: string;
};

type AbilityGuessHistory = ChampionResult[];
type SplashGuessHistory = ChampionResult[];

type ChampionInfo = {
  guessedChampion: string;
  championKey: string;
  resource: string;
  gender: number;
  position: string;
  rangeType: string;
  region: string;
  releaseYear: string;
  genre: string;
  damageType: string;
};

type ChampionComparisonResult = [ChampionInfo, ChampionComparison];

type ChampionGuessHistory = ChampionComparisonResult[];

type ItemResult = { itemId: number; name: string; isCorrect: boolean };
type ItemGuessHistory = ItemResult[];

type OldItemResult = { id: string; name: string; isCorrect: boolean };
type OldItemGuessHistory = OldItemResult[];

const getLocalStorage = <T>(key: string): T | null => {
  const value = localStorage.getItem(key);
  return value ? JSON.parse(value) : null;
};

const setLocalStorage = <T>(key: string, value: T | null | undefined): void => {
  if (value === null || value === undefined) {
    localStorage.removeItem(key);
  } else {
    localStorage.setItem(key, JSON.stringify(value));
  }
};

const getSkinGuessHistory = (): SplashGuessHistory => {
  const history = getLocalStorage<SplashGuessHistory>("skinGuessHistory");
  return history ? history : [];
};

const getItemGuessHistory = (): ItemGuessHistory => {
  const history = getLocalStorage<ItemGuessHistory>("itemGuessHistory");
  return history ? history : [];
};

const getOldItemGuessHistory = (): OldItemGuessHistory => {
  const history = getLocalStorage<OldItemGuessHistory>("oldItemGuessHistory");
  return history ? history : [];
};

const getChampionGuessHistory = (): ChampionGuessHistory => {
  const history = getLocalStorage<ChampionGuessHistory>("championGuessHistory");
  return history ? history : [];
};

const getAbilityGuessHistory = (): AbilityGuessHistory => {
  const history = getLocalStorage<AbilityGuessHistory>("abilityGuessHistory");
  return history ? history : [];
};

const addToChampionGuessHistory = (guess: ChampionComparisonResult) => {
  const history = getChampionGuessHistory();
  setLocalStorage("championGuessHistory", [...history, guess]);
};

const addToSkinGuessHistory = (guess: ChampionResult) => {
  const history = getSkinGuessHistory();
  history.push(guess);
  setLocalStorage("skinGuessHistory", history);
};

const addToItemGuessHistory = (guess: ItemResult) => {
  const history = getItemGuessHistory();
  history.push(guess);
  setLocalStorage("itemGuessHistory", history);
};

const addToOldItemGuessHistory = (guess: OldItemResult) => {
  const history = getOldItemGuessHistory();
  history.push(guess);
  setLocalStorage("oldItemGuessHistory", history);
};

const clearChampionHistory = () => {
  setLocalStorage("championGuessHistory", []);
};

/**
 * `serverGuessCount` is `guessCount` from `POST /api/guess`: the guesses in the user's current champion round, including this one.
 * Keeps only the newest entries when the server counts fewer than are stored. Returns false and changes nothing otherwise.
 */
const trimChampionGuessHistory = (serverGuessCount: number): boolean => {
  if (!Number.isInteger(serverGuessCount) || serverGuessCount < 1) {
    return false;
  }
  const history = getChampionGuessHistory();
  if (history.length <= serverGuessCount) {
    return false;
  }
  setLocalStorage("championGuessHistory", history.slice(-serverGuessCount));
  return true;
};

const clearItemHistory = () => {
  setLocalStorage("itemGuessHistory", []);
};

const clearOldItemHistory = () => {
  setLocalStorage("oldItemGuessHistory", []);
};

const clearSkinHistory = () => {
  setLocalStorage("skinGuessHistory", []);
};

const addToAbilityGuessHistory = (guess: ChampionResult) => {
  const history = getAbilityGuessHistory();
  history.push(guess);
  setLocalStorage("abilityGuessHistory", history);
};

const clearAbilityHistory = () => {
  setLocalStorage("abilityGuessHistory", []);
};

export type {
  ChampionResult,
  ChampionInfo,
  ChampionComparison,
  ChampionComparisonResult,
  ChampionGuessHistory,
  ItemResult,
  OldItemResult,
};

export {
  getLocalStorage,
  setLocalStorage,
  getSkinGuessHistory,
  getItemGuessHistory,
  getOldItemGuessHistory,
  addToSkinGuessHistory,
  addToItemGuessHistory,
  addToOldItemGuessHistory,
  clearItemHistory,
  clearOldItemHistory,
  clearSkinHistory,
  addToAbilityGuessHistory,
  clearAbilityHistory,
  getAbilityGuessHistory,
  getChampionGuessHistory,
  addToChampionGuessHistory,
  clearChampionHistory,
  trimChampionGuessHistory,
};
