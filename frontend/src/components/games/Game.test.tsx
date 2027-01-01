import { configureStore } from "@reduxjs/toolkit";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import blurModeReducer from "../../store/blurModeSlice";
import colorBlindReducer from "../../store/colorBlindSlice";
import hideResourceReducer from "../../store/hideResourceSlice";
import monochromeReducer from "../../store/monochromeSlice";
import randomRotateReducer from "../../store/randomRotateSlice";
import {
  type ChampionComparison,
  type ChampionInfo,
  getChampionGuessHistory,
} from "./history";
import Game from "./Game";
import api from "../../utils/api";

vi.mock("../../utils/api");

const info = (name: string): ChampionInfo => ({
  guessedChampion: name,
  championKey: name,
  resource: "Mana",
  gender: 1,
  position: "Middle",
  rangeType: "Ranged",
  region: "Ionia",
  releaseYear: "2011",
  genre: "Mage",
  damageType: "Magic",
});

const cmp: ChampionComparison = {
  sameResource: false,
  sameGender: false,
  sameReleaseYear: "<",
  samePosition: false,
  sameRangeType: false,
  sameRegion: false,
  sameGenre: false,
  sameDamageType: false,
};

const names = Array.from(
  { length: 17 },
  (_, i) => "Champ" + String.fromCharCode(65 + i),
);

const guessResponse = (name: string, guessCount: number) => ({
  data: {
    status: "success",
    correctGuess: false,
    properties: [info(name), cmp],
    guessCount,
  },
});

type User = ReturnType<typeof userEvent.setup>;

const renderGame = () =>
  render(
    <Provider
      store={configureStore({
        reducer: {
          colorBlindReducer,
          blurModeReducer,
          hideResourceReducer,
          monochromeReducer,
          randomRotateReducer,
        },
      })}
    >
      <MemoryRouter>
        <Game />
      </MemoryRouter>
    </Provider>,
  );

const selectChampion = async (user: User, name: string) => {
  await user.type(screen.getByRole("combobox"), name);
  await user.click(await screen.findByText(name, { selector: "span" }));
};

const flush = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

describe("Game (champion)", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(
      "championGuessHistory",
      JSON.stringify(names.slice(0, 15).map((n) => [info(n), cmp])),
    );
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve({
        data: url.endsWith("/champions")
          ? {
              status: "success",
              champions: names.map((n) => ({ value: n, image: n })),
            }
          : { status: "error" },
      }),
    );
    vi.mocked(api.post).mockResolvedValue(guessResponse("ChampP", 16));
    vi.mocked(api.put).mockResolvedValue({ data: { status: "success" } });
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  it("clicking Reroll does not submit the selected champion as a guess", async () => {
    const user = userEvent.setup();
    renderGame();

    await selectChampion(user, "ChampP");
    await user.click(screen.getByRole("button", { name: "Reroll" }));

    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.put).mock.calls[0]?.[0]).toBe("/user/champion");
    await flush();

    expect(api.post).not.toHaveBeenCalled();
    expect(localStorage.getItem("championGuessHistory")).toBe("[]");
  });

  it("a guess response that arrives after Reroll is clicked is not written to history", async () => {
    let resolvePost!: (value: ReturnType<typeof guessResponse>) => void;
    const pending = new Promise<ReturnType<typeof guessResponse>>((resolve) => {
      resolvePost = resolve;
    });
    vi.mocked(api.post).mockReturnValueOnce(
      pending as ReturnType<typeof api.post>,
    );
    const user = userEvent.setup();
    renderGame();

    await selectChampion(user, "ChampP");
    await user.click(screen.getByRole("button", { name: "Guess" }));
    await user.click(screen.getByRole("button", { name: "Reroll" }));
    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));

    await act(async () => {
      resolvePost(guessResponse("ChampP", 16));
    });
    await flush();

    expect(api.post).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("championGuessHistory")).toBe("[]");
    expect(screen.queryByAltText("ChampP")).toBeNull();
  });

  it("after Reroll a fresh mount offers previously guessed champions again", async () => {
    const user = userEvent.setup();
    const { unmount } = renderGame();

    await selectChampion(user, "ChampP");
    await user.click(screen.getByRole("button", { name: "Reroll" }));
    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    await flush();
    unmount();

    vi.mocked(api.get).mockClear();
    renderGame();
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/champions"));
    await flush();

    await user.type(screen.getByRole("combobox"), "Champ");
    expect(
      (await screen.findByText("ChampA", { selector: "span" })).isConnected,
    ).toBe(true);
    expect(screen.getByText("ChampP", { selector: "span" }).isConnected).toBe(
      true,
    );

    expect(getChampionGuessHistory()).toEqual([]);
    expect(screen.queryByAltText("ChampA")).toBeNull();
    expect(screen.queryByAltText("ChampP")).toBeNull();
  });

  it("a guess made after a failed reroll is still recorded", async () => {
    vi.mocked(api.put).mockResolvedValue({ data: { status: "error" } });
    vi.mocked(api.post).mockResolvedValue(guessResponse("ChampQ", 1));
    const user = userEvent.setup();
    renderGame();

    await selectChampion(user, "ChampP");
    await user.click(screen.getByRole("button", { name: "Reroll" }));
    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    await flush();

    await selectChampion(user, "ChampQ");
    await user.click(screen.getByRole("button", { name: "Guess" }));

    expect((await screen.findByAltText("ChampQ")).isConnected).toBe(true);
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.post).mock.calls[0]?.[1]).toEqual({
      guess: "ChampQ",
    });
    expect(
      getChampionGuessHistory().map((entry) => entry[0].championKey),
    ).toEqual(["ChampQ"]);
  });

  it("a normal guess is still appended to history", async () => {
    const user = userEvent.setup();
    renderGame();

    await selectChampion(user, "ChampP");
    await user.click(screen.getByRole("button", { name: "Guess" }));

    expect((await screen.findByAltText("ChampP")).isConnected).toBe(true);
    const history = getChampionGuessHistory();
    expect(history).toHaveLength(16);
    expect(history[history.length - 1]?.[0].championKey).toBe("ChampP");
    expect(api.put).not.toHaveBeenCalled();
  });

  describe("history left stale by the old reroll bug", () => {
    const storedKeys = () =>
      getChampionGuessHistory().map((entry) => entry[0].championKey);

    beforeEach(() => {
      localStorage.setItem(
        "championGuessHistory",
        JSON.stringify([[info("ChampP"), cmp]]),
      );
    });

    it("the next guess drops entries the server did not count and offers them again", async () => {
      vi.mocked(api.post)
        .mockResolvedValueOnce(guessResponse("ChampA", 1))
        .mockResolvedValueOnce(guessResponse("ChampP", 2));
      const user = userEvent.setup();
      renderGame();

      expect((await screen.findByAltText("ChampP")).isConnected).toBe(true);

      await selectChampion(user, "ChampA");
      await user.click(screen.getByRole("button", { name: "Guess" }));
      expect((await screen.findByAltText("ChampA")).isConnected).toBe(true);
      await flush();

      expect(storedKeys()).toEqual(["ChampA"]);
      expect(screen.queryByAltText("ChampP")).toBeNull();

      await selectChampion(user, "ChampP");
      await user.click(screen.getByRole("button", { name: "Guess" }));
      await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));

      expect(vi.mocked(api.post).mock.calls[1]?.[1]).toEqual({
        guess: "ChampP",
      });
    });

    it("a multi-entry stale history left by a settings reroll heals on the next guess", async () => {
      localStorage.setItem(
        "championGuessHistory",
        JSON.stringify(
          ["ChampA", "ChampB", "ChampC"].map((n) => [info(n), cmp]),
        ),
      );
      vi.mocked(api.post).mockResolvedValue(guessResponse("ChampD", 1));
      const user = userEvent.setup();
      renderGame();

      expect((await screen.findByAltText("ChampA")).isConnected).toBe(true);

      await selectChampion(user, "ChampD");
      await user.click(screen.getByRole("button", { name: "Guess" }));
      expect((await screen.findByAltText("ChampD")).isConnected).toBe(true);
      await flush();

      expect(storedKeys()).toEqual(["ChampD"]);
      expect(screen.queryByAltText("ChampA")).toBeNull();
      expect(screen.queryByAltText("ChampB")).toBeNull();
      expect(screen.queryByAltText("ChampC")).toBeNull();

      await user.type(screen.getByRole("combobox"), "Champ");
      expect(
        (await screen.findByText("ChampA", { selector: "span" })).isConnected,
      ).toBe(true);
      expect(screen.getByText("ChampB", { selector: "span" }).isConnected).toBe(
        true,
      );
      expect(screen.getByText("ChampC", { selector: "span" }).isConnected).toBe(
        true,
      );
    });

    it("a guess keeps the history when the server count is not lower", async () => {
      vi.mocked(api.post).mockResolvedValue(guessResponse("ChampA", 2));
      const user = userEvent.setup();
      renderGame();

      await selectChampion(user, "ChampA");
      await user.click(screen.getByRole("button", { name: "Guess" }));
      expect((await screen.findByAltText("ChampA")).isConnected).toBe(true);
      await flush();

      expect(storedKeys()).toEqual(["ChampP", "ChampA"]);
      expect(screen.getByAltText("ChampP").isConnected).toBe(true);
    });

    it("a guess keeps the history when the server reports a count of 0", async () => {
      vi.mocked(api.post).mockResolvedValue(guessResponse("ChampA", 0));
      const user = userEvent.setup();
      renderGame();

      await selectChampion(user, "ChampA");
      await user.click(screen.getByRole("button", { name: "Guess" }));
      expect((await screen.findByAltText("ChampA")).isConnected).toBe(true);
      await flush();

      expect(storedKeys()).toEqual(["ChampP", "ChampA"]);
      expect(screen.getByAltText("ChampP").isConnected).toBe(true);
    });

    it("a correct guess does not trim the history or refetch champions", async () => {
      vi.mocked(api.post).mockResolvedValue({
        data: {
          ...guessResponse("ChampA", 1).data,
          correctGuess: true,
          title: "",
        },
      });
      const user = userEvent.setup();
      renderGame();

      await selectChampion(user, "ChampA");
      await user.click(screen.getByRole("button", { name: "Guess" }));
      expect((await screen.findByText("Victory!")).isConnected).toBe(true);
      await flush();

      expect(localStorage.getItem("championGuessHistory")).toBe("[]");
      expect(
        vi.mocked(api.get).mock.calls.filter(([url]) => url === "/champions"),
      ).toHaveLength(1);
      expect(screen.getByAltText("ChampP").isConnected).toBe(true);
    });
  });
});
