import { Helmet } from "react-helmet-async";
import type { ChampionGuessResponse } from "../../types/api";
import {
  addToChampionGuessHistory,
  type ChampionComparisonResult,
  clearChampionHistory,
  getChampionGuessHistory,
  trimChampionGuessHistory,
} from "./history";
import type { ChampionOption } from "./components/champion/championOptions";
import ClueBox, { type ClueEndpoint } from "./components/ui/ClueBox";
import GuessForm from "./components/ui/GuessForm";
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

export default function Game() {
  const game = useGuessGame(config);
  return (
    <div className="container main pt-4 pb-5 mb-5">
      <Helmet>
        <title>
          Infinite LoLdle - Ultimate LoL quiz - Champion guessing game
        </title>
        <meta
          name="description"
          content="The ultimate quiz game for League of Legends enthusiasts. Guess League of Legends champions infinitely."
        />
        <link rel="canonical" href="https://www.infiniteloldle.com/" />
      </Helmet>

      <h3 className="text-center pb-3">{championPresentation.heading}</h3>

      <div className="d-flex justify-content-center mt-4 mb-3">
        <GuessForm
          className="mb-4"
          options={game.options}
          selectProps={championPresentation.selectProps}
          isSolved={game.winner !== null}
          canReroll={game.canReroll}
          onGuess={game.guess}
          onNext={game.restart}
          onReroll={game.reroll}
        />
      </div>

      <ClueBox
        key={game.round}
        guessCount={game.guessCount}
        gameType="champion"
        clueEndpoints={clueEndpoints}
      />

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
  );
}
