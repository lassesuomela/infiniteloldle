import * as oldItemV2 from "../../models/v2/oldItem";
import { readBase64 } from "../images";
import { oldItemProgress } from "./progress";
import type { GameMode, LoadedTarget } from "./types";

export type OldItemFeedback = { itemId: string | null; name: string };

const loadTarget = async (
  id: number,
): Promise<LoadedTarget<OldItemFeedback> | null> => {
  const target = await oldItemV2.findById(id);
  if (!target) return null;
  return {
    answer: {
      name: target.name,
      key: target.old_item_key ?? "",
      title: null,
    },
    asset: async () => ({
      kind: "image",
      base64: await readBase64("oldItems", `${target.old_item_key}.webp`),
    }),
    evaluate: async (guess) => {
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
    },
  };
};

export const oldItemMode: GameMode<OldItemFeedback> = {
  progress: oldItemProgress,
  unknownGuessMessage: "Nothing found with that item name",
  loadTarget,
  loadRound: async (user) => {
    if (user.currentOldItemId === null) {
      throw new Error("User has no current item");
    }
    return (await loadTarget(user.currentOldItemId))?.evaluate ?? null;
  },
};
