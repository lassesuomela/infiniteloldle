import type { champions } from "../../generated/prisma";
import * as championV2 from "../../models/v2/champion";
import { compareChampions, describeChampion } from "./championComparison";
import { championProgress } from "./progress";
import type { GameMode, LoadedTarget } from "./types";

export type ChampionFeedback = {
  properties: [
    ReturnType<typeof describeChampion>,
    ReturnType<typeof compareChampions>,
  ];
  title?: champions["title"];
};

const loadTarget = async (
  id: number,
): Promise<LoadedTarget<ChampionFeedback> | null> => {
  const target = await championV2.findById(id);
  if (!target) return null;
  return {
    answer: {
      name: target.name ?? "",
      key: target.championKey ?? "",
      title: target.title,
    },
    asset: async () => ({ kind: "none" }),
    evaluate: async (guess, rules) => {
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
            describeChampion(guessed, rules),
            compareChampions(guessed, target),
          ],
          ...(isCorrect ? { title: target.title } : {}),
        }),
      };
    },
  };
};

export const championMode: GameMode<ChampionFeedback> = {
  progress: championProgress,
  unknownGuessMessage: "Nothing found with that champion name",
  loadTarget,
  loadRound: async (user) =>
    (await loadTarget(user.currentChampion))?.evaluate ?? null,
};
