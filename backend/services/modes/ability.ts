import * as ability from "../../models/v2/ability";
import * as championV2 from "../../models/v2/champion";
import { imageAsset } from "./imageAsset";
import { abilityProgress } from "./progress";
import type { GameMode, LoadedTarget } from "./types";

export type AbilityFeedback = {
  championKey: string | null;
  name: string | null;
  abilityName?: string;
};

const loadTarget = async (
  abilityId: number,
): Promise<LoadedTarget<AbilityFeedback> | null> => {
  const target = await ability.findById(abilityId);
  if (!target) return null;
  return {
    answer: {
      name: target.champion.name ?? "",
      key: target.champion.championKey ?? "",
      title: target.name,
      image: `${target.champion.championKey}_${target.key}.webp`,
    },
    asset: async () =>
      imageAsset(
        "abilities",
        `${target.champion.championKey}_${target.key}.webp`,
      ),
    evaluate: async (guess) => {
      const guessed = await championV2.findByName(guess);
      if (!guessed) return null;
      const answer = target.champion.name;
      if (answer === null) {
        throw new Error("Missing champion name");
      }
      const isCorrect = guess.toLowerCase() === answer.toLowerCase();
      return {
        isCorrect,
        targetId: target.id,
        guessId: guessed.id,
        solvedId: target.id,
        log: { target: answer, ability: target.name, abilityKey: target.key },
        feedback: () =>
          isCorrect
            ? {
                abilityName: target.name,
                name: answer,
                championKey: target.champion.championKey,
              }
            : { name: guessed.name, championKey: guessed.championKey },
      };
    },
  };
};

export const abilityMode: GameMode<AbilityFeedback> = {
  progress: abilityProgress,
  unknownGuessMessage: "Nothing found with that champion name",
  loadTarget,
  loadRound: async (user) => {
    if (user.currentAbilityId === null) {
      throw new Error("User has no current ability");
    }
    return (await loadTarget(user.currentAbilityId))?.evaluate ?? null;
  },
};
