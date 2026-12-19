import type { users } from "../generated/prisma";
import * as abilityRepo from "../models/v2/ability";
import * as gameTracking from "../models/v2/gameTracking";
import * as skinRepo from "../models/v2/skin";
import * as userV2 from "../models/v2/user";
import { GameError } from "./errors";
import { readBase64, type ImageKind } from "./images";
import { pickRandom } from "./random";
import { remember, type Cached } from "./responseCache";

const TTL_SECONDS = 3600 * 6;

const sprite = (kind: ImageKind, fileName: string): Promise<Cached<string>> =>
  remember(fileName, TTL_SECONDS, () => readBase64(kind, fileName));

export async function getSplashArt(user: users): Promise<Cached<string>> {
  if (!user.currentSplashSkinId) {
    throw new GameError("No current splash art set for this user");
  }
  const skin = await skinRepo.findById(user.currentSplashSkinId);
  if (!skin) throw new GameError("Splash art not found for this user");
  return sprite("splash", `${skin.champion.championKey}_${skin.key}.webp`);
}

// Users created before the ability game existed have no ability yet.
async function assignAbility(user: users): Promise<users> {
  const abilityId = pickRandom(await abilityRepo.findAllIds());
  if (abilityId === undefined) {
    throw new Error("No abilities available");
  }
  const updated = await userV2.updateById(user.id, {
    currentAbilityId: abilityId,
  });
  await gameTracking.startRound({
    userId: updated.id,
    gameType: gameTracking.GameTypes.ability,
    targetId: abilityId,
  });
  return updated;
}

export async function getAbilitySprite(user: users): Promise<Cached<string>> {
  const current = user.currentAbilityId ? user : await assignAbility(user);
  if (current.currentAbilityId === null) {
    throw new Error("User has no current ability");
  }
  const ability = await abilityRepo.findById(current.currentAbilityId);
  if (!ability) throw new GameError("Ability not found for this user");
  return sprite(
    "abilities",
    `${ability.champion.championKey}_${ability.key}.webp`,
  );
}
