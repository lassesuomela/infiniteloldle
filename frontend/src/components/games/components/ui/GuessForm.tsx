import { type FormEvent, useState } from "react";
import Select, { type Props as SelectProps } from "react-select";
import { SelectTheme } from "../../styles/selectStyles";

export type GuessOption = { value: string; label: string };

export type GuessSelectProps<Option extends GuessOption> = Pick<
  SelectProps<Option, false>,
  "placeholder" | "filterOption" | "styles" | "formatOptionLabel"
>;

export type GuessFormProps<Option extends GuessOption> = {
  options: Option[];
  selectProps: GuessSelectProps<Option>;
  isSolved: boolean;
  canReroll?: boolean;
  onGuess: (guess: string) => void;
  // The Next and Reroll buttons only exist when their handler does.
  onNext?: () => void;
  onReroll?: () => void;
  className?: string;
};

export default function GuessForm<Option extends GuessOption>({
  options,
  selectProps,
  isSolved,
  canReroll,
  onGuess,
  onNext,
  onReroll,
  className = "mb-2",
}: GuessFormProps<Option>) {
  const [selected, setSelected] = useState<Option | null>(null);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (selected) {
      onGuess(selected.value);
    }
  };

  const next = () => {
    setSelected(null);
    onNext?.();
  };

  return (
    <form
      className={`form-control row g-3 ${className}`}
      onSubmit={submit}
      id="guess-form"
    >
      <Select<Option>
        {...selectProps}
        className="select"
        options={options}
        value={selected}
        onChange={(option) => setSelected(option)}
        isDisabled={isSolved}
        theme={SelectTheme}
      />

      <div className="d-flex justify-content-evenly">
        {/* Keys stop React reusing the Next button as the submit button mid-click. */}
        {isSolved ? (
          onNext && (
            <button
              key="next"
              type="button"
              className="btn btn-outline-dark mb-3 mt-1 min-vw-25"
              onClick={next}
            >
              Next
            </button>
          )
        ) : (
          <button
            key="guess"
            type="submit"
            className="btn btn-dark mb-3 mt-1 min-vw-25"
          >
            Guess
          </button>
        )}
        {!isSolved && canReroll && onReroll && (
          <button
            type="button"
            className="btn btn-outline-dark mb-3 mt-1 min-vw-25"
            onClick={onReroll}
          >
            Reroll
          </button>
        )}
      </div>
    </form>
  );
}
