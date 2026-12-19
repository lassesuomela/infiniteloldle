import { randomBytes } from "crypto";
import { logger } from "../../configs/logger";
import * as abilityRepo from "../../models/v2/ability";
import * as championRepo from "../../models/v2/champion";
import * as itemRepo from "../../models/v2/item";
import * as oldItemRepo from "../../models/v2/oldItem";
import * as skinRepo from "../../models/v2/skin";
import * as userV2 from "../../models/v2/user";
import { GameError } from "../errors";
import { pickRandom } from "../random";

const randomNickname = (): string =>
  `Teemo#${Math.random().toString(36).slice(-5).toUpperCase()}`;

const required = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) {
    throw new Error(`No ${what} to give a new player`);
  }
  return value;
};

async function firstTargets() {
  const [championIds, itemIds, oldItemIds, abilityIds] = await Promise.all([
    championRepo.findAllIds(),
    itemRepo.findAllItemIds(),
    oldItemRepo.findAllIds(),
    abilityRepo.findAllIds(),
  ]);
  const splashChampionId = required(pickRandom(championIds), "champion");
  const skins = await skinRepo.findByChampionId(splashChampionId);
  const splash = pickRandom(skins);
  if (!splash) {
    logger.error(
      { championId: splashChampionId },
      "No skins found for champion",
    );
    throw new GameError("No skins found for this champion");
  }
  return {
    currentChampion: required(pickRandom(championIds), "champion"),
    currentItemId: required(pickRandom(itemIds), "item"),
    currentOldItemId: required(pickRandom(oldItemIds), "old item"),
    currentSplashSkinId: splash.id,
    currentAbilityId: pickRandom(abilityIds),
  };
}

export async function createPlayer(
  nickname: string | undefined,
  country: string | undefined,
): Promise<string> {
  const token = randomBytes(46).toString("base64");
  await userV2.create({
    ...(await firstTargets()),
    token,
    nickname: nickname ?? randomNickname(),
    country,
    timestamp: new Date().toLocaleDateString("en"),
  });
  return token;
}
