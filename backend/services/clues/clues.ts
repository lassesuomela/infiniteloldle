import type { users } from "../../generated/prisma";
import redisCache from "../../cache/cache";
import clueConfig from "../../configs/clues";
import { GuessCountKeys } from "../../helpers/redisKeys";
import type { Cached } from "../responseCache";
import {
  abilityClueImage,
  splashClueImage,
  type ClueSubject,
} from "./clueImages";
import {
  abilityGameSubject,
  championGameSubject,
  splashGameSubject,
} from "./clueSubjects";

export type ClueDefinition = {
  type: "splash_art" | "ability";
  countKey: (userId: number) => string;
  threshold: number;
  subject: (user: users) => Promise<ClueSubject>;
  image: (subject: ClueSubject) => Promise<Cached<string>>;
};

export const championSplashClue: ClueDefinition = {
  type: "splash_art",
  countKey: GuessCountKeys.champion,
  threshold: clueConfig.champion.splashClueThreshold,
  subject: championGameSubject,
  image: splashClueImage,
};

export const championAbilityClue: ClueDefinition = {
  type: "ability",
  countKey: GuessCountKeys.champion,
  threshold: clueConfig.champion.abilityClueThreshold,
  subject: championGameSubject,
  image: abilityClueImage,
};

export const splashAbilityClue: ClueDefinition = {
  type: "ability",
  countKey: GuessCountKeys.splash,
  threshold: clueConfig.splash.abilityClueThreshold,
  subject: splashGameSubject,
  image: abilityClueImage,
};

export const abilitySplashClue: ClueDefinition = {
  type: "splash_art",
  countKey: GuessCountKeys.ability,
  threshold: clueConfig.ability.splashClueThreshold,
  subject: abilityGameSubject,
  image: splashClueImage,
};

// Resolves to null while the player hasn't guessed often enough.
export async function getClue(clue: ClueDefinition, user: users) {
  const guessCount = await redisCache.getGuessCount(clue.countKey(user.id));
  if (guessCount < clue.threshold) return null;
  const image = await clue.image(await clue.subject(user));
  return { type: clue.type, image };
}
