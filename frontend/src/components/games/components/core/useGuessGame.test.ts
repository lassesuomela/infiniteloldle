import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Reroll } from "../../../../utils/reroll";
import {
  type GuessGameConfig,
  type GuessOutcome,
  useGuessGame,
} from "./useGuessGame";

vi.mock("../../../../utils/reroll");

type Row = { name: string };
type Outcome = GuessOutcome<Row> | null;

const option = (name: string) => ({ value: name, label: name });
const wrong = (name: string, guessCount = 1): Outcome => ({
  row: { name },
  isCorrect: false,
  guessCount,
});
const right = (name: string): Outcome => ({
  row: { name },
  isCorrect: true,
  guessCount: 1,
  title: "the Fox",
});

const setup = (stored: string[] = []) => {
  let rows: Row[] = stored.map((name) => ({ name }));
  const submitGuess = vi.fn<(guess: string) => Promise<Outcome>>();
  const config: GuessGameConfig<Row, ReturnType<typeof option>> = {
    rerollType: "item",
    rerollThreshold: 2,
    history: {
      get: () => [...rows],
      add: (row) => {
        rows.push(row);
      },
      clear: () => {
        rows = [];
      },
    },
    getRowName: (row) => row.name,
    fetchOptions: () => Promise.resolve(["A", "B", "C"].map(option)),
    submitGuess,
  };
  return { config, submitGuess, stored: () => rows.map((row) => row.name) };
};

const render = async (config: ReturnType<typeof setup>["config"]) => {
  const view = renderHook(() => useGuessGame(config));
  await act(async () => {});
  return view;
};

const offered = (options: { value: string }[]) => options.map((o) => o.value);

const deferred = () => {
  let resolve!: (value: Outcome) => void;
  const promise = new Promise<Outcome>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

describe("useGuessGame", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  it("starts from the history, newest first, without offering those names", async () => {
    const { config } = setup(["A", "B"]);
    const { result } = await render(config);

    expect(result.current.rows.map((row) => row.name)).toEqual(["B", "A"]);
    expect(offered(result.current.options)).toEqual(["C"]);
    expect(result.current.guessCount).toBe(2);
    expect(result.current.wrongGuesses).toBe(2);
    expect(result.current.canReroll).toBe(true);
  });

  it("does not post an empty or repeated guess", async () => {
    const { config, submitGuess } = setup(["A"]);
    const { result } = await render(config);

    await act(async () => {
      result.current.guess("");
      result.current.guess("A");
    });

    expect(submitGuess).not.toHaveBeenCalled();
  });

  it("records a wrong guess", async () => {
    const { config, submitGuess, stored } = setup();
    submitGuess.mockResolvedValue(wrong("B", 4));
    const { result } = await render(config);

    await act(async () => result.current.guess("B"));

    expect(submitGuess).toHaveBeenCalledWith("B");
    expect(result.current.rows).toEqual([{ name: "B" }]);
    expect(stored()).toEqual(["B"]);
    expect(offered(result.current.options)).toEqual(["A", "C"]);
    expect(result.current.guessCount).toBe(4);
    expect(result.current.winner).toBeNull();
    expect(localStorage.getItem("triesPerDay")).not.toBeNull();
  });

  it.each([
    ["an error status", () => Promise.resolve(null)],
    ["a failed request", () => Promise.reject(new Error("429"))],
  ])("keeps earlier rows and offers the name again on %s", async (_, fail) => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { config, submitGuess, stored } = setup(["A"]);
    submitGuess.mockImplementation(fail);
    const { result } = await render(config);

    await act(async () => result.current.guess("B"));

    expect(submitGuess).toHaveBeenCalledOnce();
    expect(result.current.rows).toEqual([{ name: "A" }]);
    expect(stored()).toEqual(["A"]);
    expect(offered(result.current.options)).toEqual(["B", "C"]);
    expect(result.current.wrongGuesses).toBe(1);
  });

  it("a correct first guess wins, clears history and saves a first try", async () => {
    const { config, submitGuess, stored } = setup();
    submitGuess.mockResolvedValue(right("B"));
    const { result } = await render(config);

    await act(async () => result.current.guess("B"));

    expect(result.current.winner).toEqual({ name: "B" });
    expect(result.current.title).toBe("the Fox");
    expect(result.current.canReroll).toBe(false);
    expect(stored()).toEqual([]);
    expect(localStorage.getItem("firstTriesPerDay")).not.toBeNull();
    expect(localStorage.getItem("gamesPlayed")).not.toBeNull();
  });

  it("a correct later guess is not a first try", async () => {
    const { config, submitGuess } = setup(["A"]);
    submitGuess.mockResolvedValue(right("B"));
    const { result } = await render(config);

    await act(async () => result.current.guess("B"));

    expect(result.current.winner).toEqual({ name: "B" });
    expect(localStorage.getItem("firstTriesPerDay")).toBeNull();
  });

  it.each(["restart", "reroll"] as const)(
    "ignores an answer that arrives after %s",
    async (action) => {
      const { config, submitGuess, stored } = setup();
      const pending = deferred();
      submitGuess.mockReturnValue(pending.promise);
      const { result } = await render(config);

      await act(async () => result.current.guess("B"));
      await act(async () => result.current[action]());
      await act(async () => pending.resolve(wrong("B")));

      expect(submitGuess).toHaveBeenCalledOnce();
      expect(result.current.rows).toEqual([]);
      expect(stored()).toEqual([]);
      expect(localStorage.getItem("triesPerDay")).toBeNull();
    },
  );

  it("ignores a slower guess that is answered after the win", async () => {
    const { config, submitGuess, stored } = setup();
    const slow = deferred();
    submitGuess.mockReturnValueOnce(slow.promise);
    submitGuess.mockResolvedValueOnce(right("B"));
    const { result } = await render(config);

    await act(async () => result.current.guess("A"));
    await act(async () => result.current.guess("B"));
    await act(async () => slow.resolve(wrong("A")));

    expect(result.current.rows).toEqual([{ name: "B" }]);
    expect(stored()).toEqual([]);
  });

  it("restart resets the round and offers every name", async () => {
    const { config, submitGuess } = setup();
    submitGuess.mockResolvedValue(right("B"));
    const { result } = await render(config);
    await act(async () => result.current.guess("B"));

    await act(async () => result.current.restart());

    expect(result.current.rows).toEqual([]);
    expect(result.current.winner).toBeNull();
    expect(result.current.title).toBe("");
    expect(result.current.guessCount).toBe(0);
    expect(result.current.round).toBe(1);
    expect(offered(result.current.options)).toEqual(["A", "B", "C"]);
  });

  it("reroll clears the board and history and asks the server", async () => {
    const { config, stored } = setup(["A", "B"]);
    const { result } = await render(config);

    await act(async () => result.current.reroll());

    expect(Reroll).toHaveBeenCalledWith("item");
    expect(result.current.rows).toEqual([]);
    expect(stored()).toEqual([]);
  });

  it("drops the rows the server did not count when history can trim", async () => {
    const { config, submitGuess } = setup(["A"]);
    let trimmed = false;
    const trim = vi.fn(() => {
      config.history.clear();
      config.history.add({ name: "B" });
      trimmed = true;
      return true;
    });
    config.history.trim = trim;
    submitGuess.mockResolvedValue(wrong("B", 1));
    const { result } = await render(config);

    await act(async () => result.current.guess("B"));

    expect(trimmed).toBe(true);
    expect(trim).toHaveBeenCalledWith(1);
    expect(result.current.rows).toEqual([{ name: "B" }]);
    expect(offered(result.current.options)).toEqual(["A", "C"]);
  });
});
