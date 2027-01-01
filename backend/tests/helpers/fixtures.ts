import type { champions, users } from "../../generated/prisma";
import type { Db } from "../../models/v2/prismaClient";

// Stands for the transaction `withLockedUser` passes on.
export const txFixture = { fixture: "tx" } as unknown as Db;

export const userFixture = (overrides: Partial<users> = {}): users => ({
  id: 7,
  nickname: "Anonymous",
  token: "token-abcdefghij",
  currentChampion: 1,
  timestamp: "1/1/2026",
  prestige: 0,
  score: 3,
  country: null,
  currentItemId: 3001,
  currentOldItemId: 12,
  currentSplashSkinId: 40,
  currentAbilityId: 5,
  ...overrides,
});

export const championFixture = (
  overrides: Partial<champions> = {},
): champions => ({
  id: 1,
  name: "Ahri",
  championKey: "Ahri",
  title: "the Nine-Tailed Fox",
  resource: "Mana",
  skinCount: 2,
  position: "Middle",
  gender: 2,
  rangeType: "Ranged",
  region: "Ionia",
  released: "2011",
  genre: "Mage",
  damageType: "Magic",
  ...overrides,
});
