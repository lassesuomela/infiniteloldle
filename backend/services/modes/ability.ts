import * as ability from "../../models/v2/ability";
import * as championV2 from "../../models/v2/champion";
import { abilityProgress } from "./progress";
import type { GameMode } from "./types";

export type AbilityFeedback = {
  championKey: string | null;
  name: string | null;
  abilityName?: string;
};

export const abilityMode: GameMode<AbilityFeedback> = {
  progress: abilityProgress,
  unknownGuessMessage: "Nothing found with that champion name",
  loadRound: async (user) => {
    if (user.currentAbilityId === null) {
      throw new Error("User has no current ability");
    }
    const target = await ability.findById(user.currentAbilityId);
    if (!target) return null;
    return async (guess) => {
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
    };
  },
};
