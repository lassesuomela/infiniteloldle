import { GuessCountKeys } from "../../helpers/redisKeys";
import { logger } from "../../configs/logger";
import * as ability from "../../models/v2/ability";
import * as championV2 from "../../models/v2/champion";
import { GameTypes } from "../../models/v2/gameTracking";
import * as itemV2 from "../../models/v2/item";
import * as oldItemV2 from "../../models/v2/oldItem";
import * as skin from "../../models/v2/skin";
import * as userV2 from "../../models/v2/user";
import { GameError } from "../errors";
import { pickRandom } from "../random";
import type { Progress } from "./types";

export const championProgress: Progress = {
  gameType: GameTypes.champion,
  countKey: GuessCountKeys.champion,
  currentTarget: (user) => user.currentChampion,
  allIds: () => championV2.findAllIds(),
  solvedIds: (userId) => userV2.getSolvedChampionIds(userId),
  markSolved: (userId, id, count, db) =>
    userV2.addSolvedChampion(userId, id, count, db),
  clearSolved: (userId, db) => userV2.clearSolvedChampions(userId, db),
  prepareTarget: async (id) => ({
    update: { currentChampion: id },
    targetId: id,
  }),
};

export const splashProgress: Progress = {
  gameType: GameTypes.splash,
  countKey: GuessCountKeys.splash,
  currentTarget: (user) => user.currentSplashSkinId,
  allIds: () => championV2.findAllIds(),
  solvedIds: (userId) => userV2.getSolvedSplashChampionIds(userId),
  markSolved: (userId, id, count, db) =>
    userV2.addSolvedSplash(userId, id, count, db),
  clearSolved: (userId, db) => userV2.clearSolvedSplashes(userId, db),
  prepareTarget: async (championId) => {
    const chosen = pickRandom(await skin.findByChampionId(championId));
    if (!chosen) {
      logger.error({ championId }, "No skins found for champion");
      throw new GameError("No skins found for this champion");
    }
    return {
      update: { currentSplashSkinId: chosen.id },
      targetId: championId,
      targetVariantId: chosen.id,
    };
  },
};

export const abilityProgress: Progress = {
  gameType: GameTypes.ability,
  countKey: GuessCountKeys.ability,
  currentTarget: (user) => user.currentAbilityId,
  allIds: () => ability.findAllIds(),
  solvedIds: (userId) => userV2.getSolvedAbilityIds(userId),
  markSolved: (userId, id, count, db) =>
    userV2.addSolvedAbility(userId, id, count, db),
  clearSolved: (userId, db) => userV2.clearSolvedAbilities(userId, db),
  prepareTarget: async (id) => ({
    update: { currentAbilityId: id },
    targetId: id,
  }),
};

export const itemProgress: Progress = {
  gameType: GameTypes.item,
  countKey: GuessCountKeys.item,
  currentTarget: (user) => user.currentItemId,
  allIds: () => itemV2.findAllItemIds(),
  solvedIds: (userId) => userV2.getSolvedItemIds(userId),
  markSolved: (userId, id, count, db) =>
    userV2.addSolvedItem(userId, id, count, db),
  clearSolved: (userId, db) => userV2.clearSolvedItems(userId, db),
  prepareTarget: async (id) => ({
    update: { currentItemId: id },
    targetId: id,
  }),
};

export const oldItemProgress: Progress = {
  gameType: GameTypes.oldItem,
  countKey: GuessCountKeys.oldItem,
  currentTarget: (user) => user.currentOldItemId,
  allIds: () => oldItemV2.findAllIds(),
  solvedIds: (userId) => userV2.getSolvedOldItemIds(userId),
  markSolved: (userId, id, count, db) =>
    userV2.addSolvedOldItem(userId, id, count, db),
  clearSolved: (userId, db) => userV2.clearSolvedOldItems(userId, db),
  prepareTarget: async (id) => ({
    update: { currentOldItemId: id },
    targetId: id,
  }),
};
