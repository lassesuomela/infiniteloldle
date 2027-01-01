import { useState } from "react";
import PageMeta from "../layout/PageMeta";
import { useSearchParams } from "react-router-dom";
import type { ChampionGuessResponse } from "../../types/api";
import { getBooleanFromLocalStorage } from "../../utils/localStorage";
import {
  addToChampionGuessHistory,
  type ChampionComparisonResult,
  clearChampionHistory,
  getChampionGuessHistory,
  trimChampionGuessHistory,
} from "./history";
import type { ChampionOption } from "./components/champion/championOptions";
import Tutorial from "./components/champion/Tutorial";
import { useNewPlayerHelp } from "./components/core/useNewPlayerHelp";
import ClueBox, { type ClueEndpoint } from "./components/ui/ClueBox";
import GuessForm from "./components/ui/GuessForm";
import HowToPlay from "./components/ui/HowToPlay";
import { postGuess } from "./components/core/loaders";
import { championPresentation, ChampionRows } from "./modes";
import {
  type GuessGameConfig,
  useGuessGame,
} from "./components/core/useGuessGame";
import Victory from "./components/ui/Victory";

const config: GuessGameConfig<ChampionComparisonResult, ChampionOption> = {
  rerollType: "champion",
  rerollThreshold: 15,
  history: {
    get: getChampionGuessHistory,
    add: addToChampionGuessHistory,
    clear: clearChampionHistory,
    trim: trimChampionGuessHistory,
  },
  getRowName: ([champion]) => champion.guessedChampion,
  fetchOptions: championPresentation.fetchOptions,
  submitGuess: async (guess) => {
    const data = await postGuess<ChampionGuessResponse>("/guess", guess);
    if (data.status !== "success") {
      return null;
    }
    return {
      row: data.properties,
      isCorrect: data.correctGuess,
      guessCount: data.guessCount,
      title: data.title,
    };
  },
};

const clueEndpoints: ClueEndpoint[] = [
  {
    endpoint: "/clue/champion/ability",
    type: "ability",
    label: "Ability Clue",
    thresholdKey: "abilityClueThreshold",
  },
  {
    endpoint: "/clue/champion/splash",
    type: "splash",
    label: "Splash Clue",
    thresholdKey: "splashClueThreshold",
  },
];

const TUTORIAL_DONE = "tutorialDone";

export default function Game() {
  const game = useGuessGame(config);
  const help = useNewPlayerHelp(game.round);
  const [params, setParams] = useSearchParams();
  const [isTutorialDone, setIsTutorialDone] = useState(() =>
    getBooleanFromLocalStorage(TUTORIAL_DONE),
  );
  const isTutorialOpen =
    params.has("tutorial") ||
    (help !== null &&
      !isTutorialDone &&
      game.rows.length === 0 &&
      game.guessCount === 0);

  const closeTutorial = () => {
    localStorage.setItem(TUTORIAL_DONE, "true");
    setIsTutorialDone(true);
    if (params.has("tutorial")) setParams({}, { replace: true });
  };

  const guess = (name: string) => {
    if (isTutorialOpen) closeTutorial();
    game.guess(name);
  };

  return (
    <div className="container main pt-4 pb-5 mb-5">
      <PageMeta
        title="Infinite LoLdle - Ultimate LoL quiz - Champion guessing game"
        description="The ultimate quiz game for League of Legends enthusiasts. Guess League of Legends champions infinitely."
        path="/"
      />

      <div className="game-area">
        <h1 className="h3 text-center pb-3">{championPresentation.heading}</h1>

        <div className="d-flex justify-content-center mt-4 mb-3">
          <GuessForm
            className="mb-4"
            options={game.options}
            selectProps={championPresentation.selectProps}
            isSolved={game.winner !== null}
            canReroll={game.canReroll}
            onGuess={guess}
            onNext={game.restart}
            onReroll={game.reroll}
          />
        </div>

        {isTutorialOpen ? (
          <Tutorial onClose={closeTutorial} />
        ) : (
          <ClueBox
            key={game.round}
            guessCount={game.guessCount}
            gameType="champion"
            clueEndpoints={clueEndpoints}
            newPlayerThresholds={help?.clues}
          />
        )}

        <ChampionRows rows={game.rows} />

        {game.winner && (
          <Victory
            {...championPresentation.getVictory({
              key: game.winner[0].championKey,
              name: game.winner[0].guessedChampion,
            })}
            title={game.title}
            tries={game.guessCount}
          />
        )}
      </div>

      <HowToPlay mode="champion" />
    </div>
  );
}
