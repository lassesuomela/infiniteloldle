import * as championV2 from "../../models/v2/champion";
import * as skin from "../../models/v2/skin";
import { readBase64 } from "../images";
import { splashProgress } from "./progress";
import type { GameMode, LoadedTarget } from "./types";

export type SplashFeedback = {
  championKey: string | null;
  name?: string | null;
  title?: string | null;
};

const loadTarget = async (
  skinId: number,
): Promise<LoadedTarget<SplashFeedback> | null> => {
  const target = await skin.findById(skinId);
  if (!target) return null;
  return {
    answer: {
      name: target.champion.name ?? "",
      key: target.champion.championKey ?? "",
      title: target.champion.title,
    },
    asset: async () => ({
      kind: "image",
      base64: await readBase64(
        "splash",
        `${target.champion.championKey}_${target.key}.webp`,
      ),
    }),
    evaluate: async (guess) => {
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
    },
  };
};

export const splashMode: GameMode<SplashFeedback> = {
  progress: splashProgress,
  unknownGuessMessage: "Nothing found with that champion name",
  loadTarget,
  loadRound: async (user) => {
    if (user.currentSplashSkinId === null) {
      throw new Error("User has no current splash");
    }
    return (await loadTarget(user.currentSplashSkinId))?.evaluate ?? null;
  },
};
