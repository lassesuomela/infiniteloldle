import { useEffect, useState } from "react";
import { useAppSelector } from "../../store/hooks";
import type { VersusGuess, VersusMode } from "../../types/versus";
import { championRow } from "../games/components/champion/championRow";
import GuessForm, {
  type GuessOption,
  type GuessSelectProps,
} from "../games/components/ui/GuessForm";
import {
  abilityPresentation,
  championPresentation,
  ChampionRows,
  itemPresentation,
  itemSrc,
  oldItemPresentation,
  oldItemSrc,
  splashPresentation,
} from "../games/modes";

export const presentations = {
  champion: championPresentation,
  splash: splashPresentation,
  ability: abilityPresentation,
  item: itemPresentation,
  oldItem: oldItemPresentation,
};

export function answerImage(mode: VersusMode, key: string): string {
  if (mode === "item") return itemSrc(Number(key));
  if (mode === "oldItem") return oldItemSrc(key);
  return `/champions/${key}.webp`;
}

type PickerProps = {
  guessed: string[];
  onGuess: (guess: string) => void;
};

function Picker<Option extends GuessOption>({
  presentation: { fetchOptions, selectProps },
  guessed,
  onGuess,
}: PickerProps & {
  presentation: {
    selectProps: GuessSelectProps<Option>;
    fetchOptions: () => Promise<Option[] | null>;
  };
}) {
  const [options, setOptions] = useState<Option[]>([]);

  useEffect(() => {
    let isStale = false;
    fetchOptions()
      .then((loaded) => {
        if (!isStale && loaded) setOptions(loaded);
      })
      .catch((error: unknown) => {
        console.log(error);
      });
    return () => {
      isStale = true;
    };
  }, [fetchOptions]);

  const taken = new Set(guessed.map((name) => name.toLowerCase()));

  return (
    <GuessForm
      options={options.filter(
        (option) => !taken.has(option.value.toLowerCase()),
      )}
      selectProps={selectProps}
      isSolved={false}
      onGuess={onGuess}
    />
  );
}

export function ModePicker({
  mode,
  ...props
}: PickerProps & { mode: VersusMode }) {
  switch (mode) {
    case "champion":
      return <Picker presentation={championPresentation} {...props} />;
    case "splash":
      return <Picker presentation={splashPresentation} {...props} />;
    case "ability":
      return <Picker presentation={abilityPresentation} {...props} />;
    case "item":
      return <Picker presentation={itemPresentation} {...props} />;
    case "oldItem":
      return <Picker presentation={oldItemPresentation} {...props} />;
  }
}

// The player's own guesses, newest first.
export function ModeGuesses({
  mode,
  guesses,
}: {
  mode: VersusMode;
  guesses: VersusGuess[];
}) {
  const isColorBlindMode = useAppSelector(
    (state) => state.colorBlindReducer.isColorBlindMode,
  );
  const newest = [...guesses].reverse();

  if (mode === "champion") {
    return (
      <ChampionRows
        rows={newest.flatMap(({ feedback }) =>
          "properties" in feedback ? [feedback.properties] : [],
        )}
      />
    );
  }

  return (
    <div className="vs-tiles">
      {newest.map(({ guess, correct, feedback }) => {
        if ("championKey" in feedback) {
          return championRow(
            {
              key: feedback.championKey ?? "",
              name: feedback.name ?? guess,
              isCorrect: correct,
            },
            isColorBlindMode,
            true,
          );
        }
        if (!("itemId" in feedback)) return null;
        const { itemId, name } = feedback;
        return typeof itemId === "number"
          ? itemPresentation.renderRow(
              { itemId, name, isCorrect: correct },
              isColorBlindMode,
              true,
            )
          : oldItemPresentation.renderRow(
              { id: itemId ?? "", name, isCorrect: correct },
              isColorBlindMode,
              true,
            );
      })}
    </div>
  );
}
