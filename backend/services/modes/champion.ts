import * as championV2 from "../../models/v2/champion";
import { compareChampions, describeChampion } from "./championComparison";
import { championProgress } from "./progress";
import type { GameMode } from "./types";

export const championMode: GameMode = {
  progress: championProgress,
  unknownGuessMessage: "Nothing found with that champion name",
  loadRound: async (user) => {
    const target = await championV2.findById(user.currentChampion);
    if (!target) return null;
    return async (guess) => {
      const guessed = await championV2.findByName(guess);
      if (!guessed) return null;
      const isCorrect = guess === target.name;
      return {
        isCorrect,
        targetId: target.id,
        guessId: guessed.id,
        solvedId: target.id,
        log: { target: target.name },
        feedback: () => ({
          properties: [
            describeChampion(guessed),
            compareChampions(guessed, target),
          ],
          ...(isCorrect ? { title: target.title } : {}),
        }),
      };
    };
  },
};
