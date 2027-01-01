import { useEffect, useState } from "react";
import { useAppSelector } from "../../../store/hooks";
import type { VersusGuess, VersusMode } from "../../../types/versus";
import { championRow } from "../../games/components/champion/championRow";
import GuessForm, {
  type GuessOption,
  type GuessSelectProps,
} from "../../games/components/ui/GuessForm";
import { useIsMobile } from "./useIsMobile";
import {
  abilityPresentation,
  championPresentation,
  ChampionRows,
  itemPresentation,
  itemSrc,
  oldItemPresentation,
  oldItemSrc,
  splashPresentation,
} from "../../games/modes";

export const presentations = {
  champion: championPresentation,
  splash: splashPresentation,
  ability: abilityPresentation,
  item: itemPresentation,
  oldItem: oldItemPresentation,
};

// Not the picture the room sent: that one may be grey or upside down.
export function answerImage(
  mode: VersusMode,
  { key, image }: { key: string; image?: string | undefined },
): string {
  if (mode === "item") return itemSrc(Number(key));
  if (mode === "oldItem") return oldItemSrc(key);
  if (image !== undefined && mode === "splash") return `/splash_arts/${image}`;
  if (image !== undefined && mode === "ability") return `/abilities/${image}`;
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
  const [hasFailed, setHasFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // The keyboard would cover the picture on a phone.
  const isMobile = useIsMobile();

  useEffect(() => {
    let isStale = false;
    fetchOptions()
      .then((loaded) => {
        if (isStale) return;
        if (loaded) setOptions(loaded);
        else setHasFailed(true);
      })
      .catch(() => {
        if (!isStale) setHasFailed(true);
      });
    return () => {
      isStale = true;
    };
  }, [fetchOptions, attempt]);

  const retry = () => {
    setHasFailed(false);
    setAttempt((previous) => previous + 1);
  };

  // Without the list there is nothing to guess with.
  if (hasFailed) {
    return (
      <p className="vs-error" role="alert">
        {"Couldn't load the list to guess from. "}
        <button type="button" className="vs-link" onClick={retry}>
          Try again
        </button>
      </p>
    );
  }

  const taken = new Set(guessed.map((name) => name.toLowerCase()));

  return (
    <GuessForm
      options={options.filter(
        (option) => !taken.has(option.value.toLowerCase()),
      )}
      selectProps={selectProps}
      isSolved={false}
      clearOnGuess
      focusOnMount={!isMobile}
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
        ignoreOwnSettings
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
