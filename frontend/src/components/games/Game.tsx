import { Helmet } from "react-helmet-async";
import { useAppSelector } from "../../store/hooks";
import type { ChampionGuessResponse } from "../../types/api";
import {
  addToChampionGuessHistory,
  type ChampionComparisonResult,
  clearChampionHistory,
  getChampionGuessHistory,
  trimChampionGuessHistory,
} from "./history";
import ChampionDetails from "./components/champion/ChampionDetails";
import type { ChampionOption } from "./components/champion/championOptions";
import { championVictory } from "./components/champion/championRow";
import ClueBox, { type ClueEndpoint } from "./components/ui/ClueBox";
import Titles from "./components/champion/GameTitle";
import GuessForm from "./components/ui/GuessForm";
import { fetchChampionOptions, postGuess } from "./components/core/loaders";
import { championSelect } from "./components/selectPresets";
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
  fetchOptions: fetchChampionOptions,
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
  const isColorBlindMode = useAppSelector(
    (state) => state.colorBlindReducer.isColorBlindMode,
  );
  const hideResource = useAppSelector(
    (state) => state.hideResourceReducer.hideResource,
  );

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
      </Helmet>

      <h3 className="text-center pb-3">Start guessing your champion</h3>

      <div className="d-flex justify-content-center mt-4 mb-3">
        <GuessForm
          className="mb-4"
          options={game.options}
          selectProps={championSelect}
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

      <div className="scroll-container">
        {game.rows.length > 0 && <Titles />}

        <div id="champions">
          {game.rows.map(([champion, similarites]) => (
            <ChampionDetails
              key={champion.championKey}
              championKey={champion.championKey}
              gender={champion.gender}
              genre={champion.genre}
              resource={champion.resource}
              rangeTypes={champion.rangeType}
              positions={champion.position}
              releaseYear={champion.releaseYear}
              regions={champion.region}
              damageType={champion.damageType}
              similarites={similarites}
              isColorBlindMode={isColorBlindMode}
              hideResource={hideResource}
              name={champion.guessedChampion}
            />
          ))}
        </div>
      </div>

      {game.winner && (
        <Victory
          {...championVictory({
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
