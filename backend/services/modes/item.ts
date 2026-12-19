import * as itemV2 from "../../models/v2/item";
import { itemProgress } from "./progress";
import type { GameMode } from "./types";

export type ItemFeedback = { itemId: number; name: string };

export const itemMode: GameMode<ItemFeedback> = {
  progress: itemProgress,
  unknownGuessMessage: "No item with that name",
  loadRound: async (user) => {
    if (user.currentItemId === null) {
      throw new Error("User has no current item");
    }
    const target = await itemV2.findByItemId(user.currentItemId);
    if (!target) return null;
    return async (guess) => {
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
    };
  },
};
