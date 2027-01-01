import type { ReactNode } from "react";
import { useAppSelector } from "../../../../store/hooks";
import ClueBox, { type ClueEndpoint, type ClueGameType } from "./ClueBox";
import GuessForm, {
  type GuessOption,
  type GuessSelectProps,
} from "./GuessForm";
import GuessImage from "./GuessImage";
import HowToPlay from "./HowToPlay";
import { type GuessGameConfig, useGuessGame } from "../core/useGuessGame";
import { useGuessImage } from "../core/useGuessImage";
import Victory from "./Victory";

export type ImageGuessGameConfig<
  Row,
  Option extends GuessOption,
> = GuessGameConfig<Row, Option> & {
  heading: string;
  image: { containerId: string; id: string; alt: string };
  fetchImage: () => Promise<string | null>;
  selectProps: GuessSelectProps<Option>;
  clues?: { gameType: ClueGameType; endpoints: ClueEndpoint[] };
  renderRow: (row: Row, isColorBlindMode: boolean) => ReactNode;
  getVictory: (winner: Row) => {
    name: string;
    imageSrc: string;
    imageClassName?: string;
  };
};

export default function ImageGuessGame<Row, Option extends GuessOption>({
  config,
}: {
  config: ImageGuessGameConfig<Row, Option>;
}) {
  const game = useGuessGame(config);
  const imageSrc = useGuessImage(config.fetchImage, game.round);
  const isColorBlindMode = useAppSelector(
    (state) => state.colorBlindReducer.isColorBlindMode,
  );

  return (
    <div className="container main pt-4 pb-5 mb-5">
      <div className="game-area">
        <h1 className="h3 text-center pb-3">{config.heading}</h1>

        <div
          className="container d-flex justify-content-center shadow"
          id={config.image.containerId}
        >
          <GuessImage
            id={config.image.id}
            alt={config.image.alt}
            src={imageSrc}
            guessCount={game.wrongGuesses}
            isSolved={game.winner !== null}
          />
        </div>

        <div className="d-flex justify-content-center mt-4 pt-3 mb-3">
          <GuessForm
            options={game.options}
            selectProps={config.selectProps}
            isSolved={game.winner !== null}
            canReroll={game.canReroll}
            onGuess={game.guess}
            onNext={game.restart}
            onReroll={game.reroll}
          />
        </div>

        {config.clues && (
          <ClueBox
            key={game.round}
            guessCount={game.guessCount}
            gameType={config.clues.gameType}
            clueEndpoints={config.clues.endpoints}
          />
        )}

        <div id="championsImgs" className="container">
          {game.rows.map((row) => config.renderRow(row, isColorBlindMode))}
        </div>

        {game.winner !== null && (
          <Victory
            {...config.getVictory(game.winner)}
            title={game.title}
            tries={game.guessCount}
          />
        )}
      </div>

      <HowToPlay mode={config.rerollType} />
    </div>
  );
}
