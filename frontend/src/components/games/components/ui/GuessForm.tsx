import { type FormEvent, useEffect, useRef, useState } from "react";
import Select, {
  type Props as SelectProps,
  type SelectInstance,
} from "react-select";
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
  // Empties the field after a guess, and keeps focus there for the next one.
  clearOnGuess?: boolean;
  // Puts the cursor in the field when the form appears.
  focusOnMount?: boolean;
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
  clearOnGuess = false,
  focusOnMount = false,
  canReroll,
  onGuess,
  onNext,
  onReroll,
  className = "mb-2",
}: GuessFormProps<Option>) {
  const [selected, setSelected] = useState<Option | null>(null);
  const select = useRef<SelectInstance<Option, false>>(null);

  useEffect(() => {
    if (focusOnMount) select.current?.focus();
  }, [focusOnMount]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (selected) {
      onGuess(selected.value);
      if (clearOnGuess) {
        setSelected(null);
        select.current?.focus();
      }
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
        ref={select}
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
            disabled={clearOnGuess && selected === null}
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
