import * as itemV2 from "../../models/v2/item";
import { readImage } from "../images";
import { itemProgress } from "./progress";
import type { GameMode, LoadedTarget } from "./types";

export type ItemFeedback = { itemId: number; name: string };

const loadTarget = async (
  itemId: number,
): Promise<LoadedTarget<ItemFeedback> | null> => {
  const target = await itemV2.findByItemId(itemId);
  if (!target) return null;
  return {
    answer: { name: target.name, key: String(target.itemId), title: null },
    asset: async () => ({
      kind: "image",
      source: await readImage("items", `${target.itemId}.webp`),
    }),
    evaluate: async (guess) => {
      const guessed = await itemV2.findByName(guess);
      if (!guessed) return null;
      const isCorrect = guess === target.name;
      const answer = isCorrect ? target : guessed;
      return {
        isCorrect,
        targetId: target.itemId,
        guessId: guessed.itemId,
        solvedId: target.itemId,
        log: { target: target.name },
        feedback: () => ({ itemId: answer.itemId, name: answer.name }),
      };
    },
  };
};

export const itemMode: GameMode<ItemFeedback> = {
  progress: itemProgress,
  unknownGuessMessage: "No item with that name",
  loadTarget,
  loadRound: async (user) => {
    if (user.currentItemId === null) {
      throw new Error("User has no current item");
    }
    return (await loadTarget(user.currentItemId))?.evaluate ?? null;
  },
};
