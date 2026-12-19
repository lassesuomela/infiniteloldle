import * as championV2 from "../../models/v2/champion";
import * as skin from "../../models/v2/skin";
import { splashProgress } from "./progress";
import type { GameMode } from "./types";

export type SplashFeedback = {
  championKey: string | null;
  name?: string | null;
  title?: string | null;
};

export const splashMode: GameMode<SplashFeedback> = {
  progress: splashProgress,
  unknownGuessMessage: "Nothing found with that champion name",
  loadRound: async (user) => {
    if (user.currentSplashSkinId === null) {
      throw new Error("User has no current splash");
    }
    const target = await skin.findById(user.currentSplashSkinId);
    if (!target) return null;
    return async (guess) => {
      const guessed = await championV2.findByName(guess);
      if (!guessed) return null;
      const isCorrect = guess === target.champion.name;
      return {
        isCorrect,
        targetId: target.champion.id,
        targetVariantId: target.id,
        guessId: guessed.id,
        solvedId: target.champion.id,
        log: { target: target.champion.name, skin: target.name },
        feedback: () =>
          isCorrect
            ? {
                championKey: guessed.championKey,
                title: target.champion.title,
              }
            : { championKey: guessed.championKey, name: guessed.name },
      };
    };
  },
};
