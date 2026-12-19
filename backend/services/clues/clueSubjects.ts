import type { users } from "../../generated/prisma";
import * as abilityRepo from "../../models/v2/ability";
import * as championRepo from "../../models/v2/champion";
import * as skinRepo from "../../models/v2/skin";
import { GameError } from "../errors";
import type { ClueSubject } from "./clueImages";

// The champion a clue is about, for each game.
export const championGameSubject = async (
  user: users,
): Promise<ClueSubject> => {
  const champion = await championRepo.findById(user.currentChampion);
  if (!champion) throw new GameError("Champion not found");
  return champion;
};

export const splashGameSubject = async (user: users): Promise<ClueSubject> => {
  if (!user.currentSplashSkinId) {
    throw new GameError("No current splash art set for this user");
  }
  const skin = await skinRepo.findById(user.currentSplashSkinId);
  if (!skin) throw new GameError("Splash art not found for this user");
  return skin.champion;
};

export const abilityGameSubject = async (user: users): Promise<ClueSubject> => {
  if (!user.currentAbilityId) {
    throw new GameError("No current ability set for this user");
  }
  const ability = await abilityRepo.findById(user.currentAbilityId);
  if (!ability) throw new GameError("Ability not found for this user");
  return ability.champion;
};
