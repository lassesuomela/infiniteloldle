import type { AbilityGuessResponse, ChampionResult } from "../../types/api";
import {
  addToAbilityGuessHistory,
  clearAbilityHistory,
  getAbilityGuessHistory,
} from "./history";
import type { ChampionOption } from "./components/champion/championOptions";
import {
  championRow,
  championVictory,
} from "./components/champion/championRow";
import ImageGuessGame, {
  type ImageGuessGameConfig,
} from "./components/ui/ImageGuessGame";
import {
  base64Image,
  fetchChampionOptions,
  imageLoader,
  postGuess,
} from "./components/core/loaders";
import { championSelect } from "./components/selectPresets";

const config: ImageGuessGameConfig<ChampionResult, ChampionOption> = {
  heading: "Whose ability is this?",
  image: {
    containerId: "itemContainer",
    id: "abilityImg",
    alt: "Ability to guess",
  },
  rerollType: "ability",
  rerollThreshold: 15,
  history: {
    get: getAbilityGuessHistory,
    add: addToAbilityGuessHistory,
    clear: clearAbilityHistory,
  },
  getRowName: (result) => result.name,
  fetchOptions: fetchChampionOptions,
  fetchImage: imageLoader("/ability", base64Image),
  submitGuess: async (guess) => {
    const data = await postGuess<AbilityGuessResponse>("/ability", guess);
    if (data.status !== "success") {
      return null;
    }
    return {
      row: {
        key: data.championKey ?? "",
        name: data.name ?? "",
        isCorrect: data.correctGuess,
      },
      isCorrect: data.correctGuess,
      guessCount: data.guessCount,
    };
  },
  selectProps: { ...championSelect, placeholder: "Type champion name" },
  clues: {
    gameType: "ability",
    endpoints: [
      {
        endpoint: "/clue/ability/splash",
        type: "splash",
        label: "Splash Clue",
        thresholdKey: "splashClueThreshold",
      },
    ],
  },
  renderRow: championRow,
  getVictory: championVictory,
};

export default function AbilityGuessingGame() {
  return <ImageGuessGame config={config} />;
}
