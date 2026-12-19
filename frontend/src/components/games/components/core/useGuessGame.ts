import { useEffect, useRef, useState } from "react";
import { Reroll, type RerollType } from "../../../../utils/reroll";
import {
  saveFirstTries,
  saveGamesPlayed,
  saveTries,
} from "../../../../utils/saveStats";
import type { GuessOption } from "../ui/GuessForm";

export type GuessHistory<Row> = {
  /** Oldest first. */
  get: () => Row[];
  add: (row: Row) => void;
  clear: () => void;
  trim?: (serverGuessCount: number) => boolean;
};

export type GuessOutcome<Row> = {
  row: Row;
  isCorrect: boolean;
  guessCount?: number;
  title?: string | null;
};

/** Must be referentially stable, so define it outside the component. */
export type GuessGameConfig<Row, Option extends GuessOption> = {
  rerollType: RerollType;
  rerollThreshold: number;
  history: GuessHistory<Row>;
  getRowName: (row: Row) => string;
  /** Resolves to null when the server answers with an error status. */
  fetchOptions: () => Promise<Option[] | null>;
  submitGuess: (guess: string) => Promise<GuessOutcome<Row> | null>;
};

export function useGuessGame<Row, Option extends GuessOption>(
  config: GuessGameConfig<Row, Option>,
) {
  const { history, getRowName, fetchOptions, submitGuess } = config;

  const readRows = () => history.get().reverse();
  const [rows, setRows] = useState<Row[]>(readRows);
  // Includes guesses still waiting for an answer, unlike `rows`.
  const [guessed, setGuessed] = useState<string[]>(() => rows.map(getRowName));
  const [allOptions, setOptions] = useState<Option[]>([]);
  const [winner, setWinner] = useState<Row | null>(null);
  const [title, setTitle] = useState("");
  const [guessCount, setGuessCount] = useState(rows.length);
  const [round, setRound] = useState(0);
  // Answers to guesses sent before a win, Next or Reroll belong to an old target.
  const target = useRef(0);

  useEffect(() => {
    let isStale = false;
    fetchOptions()
      .then((options) => {
        if (!isStale && options) {
          setOptions(options);
        }
      })
      .catch((error: unknown) => {
        console.log(error);
      });
    return () => {
      isStale = true;
    };
  }, [fetchOptions, round]);

  const clearBoard = () => {
    target.current += 1;
    setRows([]);
    setGuessed([]);
    setGuessCount(0);
  };

  const guess = (name: string) => {
    if (!name || guessed.includes(name)) {
      return;
    }

    const isFirstGuess = guessed.length === 0;
    const sentFor = target.current;
    setGuessed((previous) => [...previous, name]);

    const takeBack = () => {
      setGuessed((previous) => previous.filter((other) => other !== name));
    };

    submitGuess(name)
      .then((outcome) => {
        if (sentFor !== target.current) {
          return;
        }
        if (!outcome) {
          takeBack();
          return;
        }
        saveTries(1);
        setRows((previous) => [outcome.row, ...previous]);
        history.add(outcome.row);
        if (outcome.guessCount !== undefined) {
          setGuessCount(outcome.guessCount);
        }

        if (outcome.isCorrect) {
          target.current += 1;
          if (isFirstGuess) {
            saveFirstTries();
          }
          saveGamesPlayed();
          history.clear();
          setWinner(() => outcome.row);
          setTitle(outcome.title ?? "");
        } else if (
          outcome.guessCount !== undefined &&
          history.trim?.(outcome.guessCount)
        ) {
          // The server count is authoritative: older entries are from an earlier target.
          const kept = readRows();
          setRows(kept);
          setGuessed(kept.map(getRowName));
        }
      })
      .catch((error: unknown) => {
        console.log(error);
        if (sentFor === target.current) {
          takeBack();
        }
      });
  };

  const restart = () => {
    clearBoard();
    history.clear();
    setWinner(null);
    setTitle("");
    setRound((previous) => previous + 1);
  };

  const reroll = () => {
    clearBoard();
    history.clear();
    Reroll(config.rerollType);
  };

  return {
    rows,
    options: allOptions.filter((option) => !guessed.includes(option.value)),
    winner,
    title,
    guessCount,
    wrongGuesses: guessed.length,
    canReroll: winner === null && guessed.length >= config.rerollThreshold,
    round,
    guess,
    restart,
    reroll,
  };
}
