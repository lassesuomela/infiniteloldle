import type { ChampionResult, SplashGuessResponse } from "../../types/api";
import {
  addToSkinGuessHistory,
  clearSkinHistory,
  getSkinGuessHistory,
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
  heading: "Whose splash art is this?",
  image: {
    containerId: "spriteContainer",
    id: "spriteImg",
    alt: "Champion splash art.",
  },
  rerollType: "splash",
  rerollThreshold: 15,
  history: {
    get: getSkinGuessHistory,
    add: addToSkinGuessHistory,
    clear: clearSkinHistory,
  },
  getRowName: (result) => result.name,
  fetchOptions: fetchChampionOptions,
  fetchImage: imageLoader("/splash", base64Image),
  submitGuess: async (guess) => {
    const data = await postGuess<SplashGuessResponse>("/splash", guess);
    if (data.status !== "success") {
      return null;
    }
    return {
      row: {
        key: data.championKey ?? "",
        // A correct answer has no name; the guess is the name then.
        name: data.name ?? guess,
        isCorrect: data.correctGuess,
      },
      isCorrect: data.correctGuess,
      guessCount: data.guessCount,
      title: data.title,
    };
  },
  selectProps: championSelect,
  clues: {
    gameType: "splash",
    endpoints: [
      {
        endpoint: "/clue/splash/ability",
        type: "ability",
        label: "Ability Clue",
        thresholdKey: "abilityClueThreshold",
      },
    ],
  },
  renderRow: championRow,
  getVictory: championVictory,
};

export default function SplashArtGame() {
  return <ImageGuessGame config={config} />;
}
