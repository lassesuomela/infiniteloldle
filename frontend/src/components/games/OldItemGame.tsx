import type { OldItemGuessResponse, OldItemResult } from "../../types/api";
import {
  addToOldItemGuessHistory,
  clearOldItemHistory,
  getOldItemGuessHistory,
} from "./history";
import type { GuessOption } from "./components/ui/GuessForm";
import ImageGuessGame, {
  type ImageGuessGameConfig,
} from "./components/ui/ImageGuessGame";
import { base64Image, imageLoader, postGuess } from "./components/core/loaders";
import { oldItemPresentation } from "./modes";

const config: ImageGuessGameConfig<OldItemResult, GuessOption> = {
  ...oldItemPresentation,
  rerollType: "oldItem",
  rerollThreshold: 10,
  history: {
    get: getOldItemGuessHistory,
    add: addToOldItemGuessHistory,
    clear: clearOldItemHistory,
  },
  getRowName: (result) => result.name,
  fetchImage: imageLoader("/oldItem", base64Image),
  submitGuess: async (guess) => {
    const data = await postGuess<OldItemGuessResponse>("/oldItem", guess);
    if (data.status !== "success") {
      return null;
    }
    return {
      row: {
        id: data.itemId ?? "",
        name: data.name,
        isCorrect: data.correctGuess,
      },
      isCorrect: data.correctGuess,
      guessCount: data.guessCount,
    };
  },
};

export default function OldItemGame() {
  return <ImageGuessGame config={config} />;
}
