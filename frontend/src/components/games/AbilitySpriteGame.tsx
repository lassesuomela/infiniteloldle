import type { AbilityGuessResponse, ChampionResult } from "../../types/api";
import {
  addToAbilityGuessHistory,
  clearAbilityHistory,
  getAbilityGuessHistory,
} from "./history";
import type { ChampionOption } from "./components/champion/championOptions";
import ImageGuessGame, {
  type ImageGuessGameConfig,
} from "./components/ui/ImageGuessGame";
import { base64Image, imageLoader, postGuess } from "./components/core/loaders";
import { abilityPresentation } from "./modes";

const config: ImageGuessGameConfig<ChampionResult, ChampionOption> = {
  ...abilityPresentation,
  rerollType: "ability",
  rerollThreshold: 15,
  history: {
    get: getAbilityGuessHistory,
    add: addToAbilityGuessHistory,
    clear: clearAbilityHistory,
  },
  getRowName: (result) => result.name,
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
};

export default function AbilityGuessingGame() {
  return <ImageGuessGame config={config} />;
}
