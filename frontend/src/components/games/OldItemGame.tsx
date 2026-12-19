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
import {
  base64Image,
  imageLoader,
  itemOptionsLoader,
  postGuess,
} from "./components/core/loaders";
import ResultTile from "./components/ui/ResultTile";
import { itemSelect } from "./components/selectPresets";

const imageSrc = (id: string) => `/old_items/${id}.webp`;

const config: ImageGuessGameConfig<OldItemResult, GuessOption> = {
  heading: "Which legacy item is this?",
  image: {
    containerId: "itemContainer",
    id: "spriteImg",
    alt: "Item sprite.",
  },
  rerollType: "oldItem",
  rerollThreshold: 10,
  history: {
    get: getOldItemGuessHistory,
    add: addToOldItemGuessHistory,
    clear: clearOldItemHistory,
  },
  getRowName: (result) => result.name,
  fetchOptions: itemOptionsLoader("/oldItems"),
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
  selectProps: itemSelect,
  renderRow: (result, isColorBlindMode) => (
    <ResultTile
      key={result.id}
      id={`itemImg-${result.id}`}
      imageSrc={imageSrc(result.id)}
      alt={result.name}
      tooltip={result.name}
      isCorrect={result.isCorrect}
      isColorBlindMode={isColorBlindMode}
    />
  ),
  getVictory: (result) => ({
    name: result.name,
    imageSrc: imageSrc(result.id),
    imageClassName: "itemImg",
  }),
};

export default function OldItemGame() {
  return <ImageGuessGame config={config} />;
}
