import * as oldItemV2 from "../../models/v2/oldItem";
import { oldItemProgress } from "./progress";
import type { GameMode } from "./types";

export type OldItemFeedback = { itemId: string | null; name: string };

export const oldItemMode: GameMode<OldItemFeedback> = {
  progress: oldItemProgress,
  unknownGuessMessage: "Nothing found with that item name",
  loadRound: async (user) => {
    if (user.currentOldItemId === null) {
      throw new Error("User has no current item");
    }
    const target = await oldItemV2.findById(user.currentOldItemId);
    if (!target) return null;
    return async (guess) => {
      const guessed = await oldItemV2.findByName(guess);
      if (!guessed) return null;
      const isCorrect = guess === target.name;
      return {
        isCorrect,
        targetId: target.id,
        guessId: guessed.id,
        solvedId: target.id,
        log: { target: target.name },
        feedback: () => ({
          itemId: guessed.old_item_key,
          name: isCorrect ? target.name : guessed.name,
        }),
      };
    };
  },
};
