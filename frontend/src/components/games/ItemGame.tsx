import type { ItemGuessResponse, ItemResult } from "../../types/api";
import {
  addToItemGuessHistory,
  clearItemHistory,
  getItemGuessHistory,
} from "./history";
import type { GuessOption } from "./components/ui/GuessForm";
import ImageGuessGame, {
  type ImageGuessGameConfig,
} from "./components/ui/ImageGuessGame";
import { base64Image, imageLoader, postGuess } from "./components/core/loaders";
import { itemPresentation } from "./modes";

const config: ImageGuessGameConfig<ItemResult, GuessOption> = {
  ...itemPresentation,
  rerollType: "item",
  rerollThreshold: 10,
  history: {
    get: getItemGuessHistory,
    add: addToItemGuessHistory,
    clear: clearItemHistory,
  },
  getRowName: (result) => result.name,
  fetchImage: imageLoader("/item", base64Image),
  submitGuess: async (guess) => {
    const data = await postGuess<ItemGuessResponse>("/item", guess);
    if (data.status !== "success") {
      return null;
    }
    return {
      row: {
        itemId: data.itemId,
        name: data.name,
        isCorrect: data.correctGuess,
      },
      isCorrect: data.correctGuess,
      guessCount: data.guessCount,
    };
  },
};

export default function ItemGame() {
  return <ImageGuessGame config={config} />;
}
