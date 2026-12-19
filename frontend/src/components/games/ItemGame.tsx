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
import {
  imageLoader,
  itemOptionsLoader,
  postGuess,
} from "./components/core/loaders";
import ResultTile from "./components/ui/ResultTile";
import { itemSelect } from "./components/selectPresets";

const imageSrc = (itemId: number) => `/items/${itemId}.webp`;

const config: ImageGuessGameConfig<ItemResult, GuessOption> = {
  heading: "Which item is this?",
  image: {
    containerId: "itemContainer",
    id: "spriteImg",
    alt: "Item sprite.",
  },
  rerollType: "item",
  rerollThreshold: 10,
  history: {
    get: getItemGuessHistory,
    add: addToItemGuessHistory,
    clear: clearItemHistory,
  },
  getRowName: (result) => result.name,
  fetchOptions: itemOptionsLoader("/items"),
  fetchImage: imageLoader("/item", imageSrc),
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
  selectProps: itemSelect,
  renderRow: (result, isColorBlindMode) => (
    <ResultTile
      key={result.itemId}
      id={`itemImg-${result.itemId}`}
      imageSrc={imageSrc(result.itemId)}
      alt={result.name}
      tooltip={result.name}
      isCorrect={result.isCorrect}
      isColorBlindMode={isColorBlindMode}
    />
  ),
  getVictory: (result) => ({
    name: result.name,
    imageSrc: imageSrc(result.itemId),
    imageClassName: "itemImg",
  }),
};

export default function ItemGame() {
  return <ImageGuessGame config={config} />;
}
