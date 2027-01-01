import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../store/store";
import api from "../../utils/api";
import Game from "./Game";

vi.mock("../../utils/api");

const HELP = { clues: { abilityClueThreshold: 2, splashClueThreshold: 5 } };
let help: typeof HELP | null;

const guessed = (name: string, guessCount: number, correctGuess = false) => ({
  data: {
    status: "success",
    correctGuess,
    guessCount,
    properties: [
      {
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
      },
      {
        sameResource: false,
        sameGender: false,
        sameReleaseYear: "<",
        samePosition: false,
        sameRangeType: false,
        sameRegion: false,
        sameGenre: false,
        sameDamageType: false,
      },
    ],
  },
});

const open = (path = "/") =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Game />
      </MemoryRouter>
    </Provider>,
  );

const guess = async (name: string) => {
  await userEvent.type(screen.getByRole("combobox"), name);
  await userEvent.click(await screen.findByText(name, { selector: "span" }));
  await userEvent.click(screen.getByRole("button", { name: "Guess" }));
};

const tutorial = () => screen.findByRole("region", { name: "How to play" });
const noTutorial = () =>
  expect(
    screen.queryByRole("region", { name: "How to play" }),
  ).not.toBeInTheDocument();
const userRequests = () =>
  vi.mocked(api.get).mock.calls.filter(([path]) => path === "/user").length;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("token", "abc");
  help = HELP;
  vi.mocked(api.get).mockImplementation(async (path) => {
    if (path === "/user")
      return { data: { status: "success", player: { newPlayerHelp: help } } };
    if (path === "/config")
      return {
        data: {
          status: "success",
          config: {
            clue: {
              champion: { abilityClueThreshold: 5, splashClueThreshold: 12 },
            },
          },
        },
      };
    return {
      data: {
        status: "success",
        champions: ["Teemo", "Zed"].map((value) => ({ value, image: value })),
      },
    };
  });
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("a new player with extra help", () => {
  it("can play the tutorial through without sending a guess", async () => {
    open();
    await tutorial();
    await userEvent.click(screen.getByRole("button", { name: "Darius" }));
    expect(screen.getByText(/^Not Darius/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Lux" }));
    expect(screen.getByText(/^Yes, Lux!/)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Start playing" }),
    );

    noTutorial();
    expect(api.post).not.toHaveBeenCalled();
    expect(localStorage.getItem("championGuessHistory")).toBeNull();
  });

  it("can skip it for good, and then sees when the clues come", async () => {
    const { unmount } = open();
    await tutorial();
    await userEvent.click(screen.getByRole("button", { name: "Skip" }));
    noTutorial();
    expect(
      await screen.findByRole("button", { name: "Ability Clue in 2 guesses" }),
    ).toBeDisabled();
    unmount();

    open();
    await screen.findByRole("button", { name: "Ability Clue in 2 guesses" });
    noTutorial();
  });

  it("can guess right away, which closes the tutorial", async () => {
    vi.mocked(api.post).mockResolvedValue(guessed("Teemo", 1));
    open();
    await tutorial();
    await guess("Teemo");

    noTutorial();
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByRole("button", { name: "Ability Clue in 1 guess" }),
    ).toBeDisabled();
    vi.mocked(api.post).mockResolvedValue(guessed("Zed", 2));
    await guess("Zed");
    expect(
      await screen.findByRole("button", { name: "Show Ability Clue" }),
    ).toBeEnabled();
  });

  it("plays on without help after the first solve", async () => {
    vi.mocked(api.post).mockResolvedValue(guessed("Teemo", 1, true));
    open();
    await tutorial();
    await guess("Teemo");
    help = null;
    await userEvent.click(await screen.findByRole("button", { name: /Next/ }));

    await waitFor(() => expect(userRequests()).toBe(2));
    await waitFor(() =>
      expect(screen.queryByText("💡 Clues")).not.toBeInTheDocument(),
    );
    noTutorial();
  });
});

describe("everyone else", () => {
  beforeEach(() => {
    help = null;
  });

  it("sees the game as it was", async () => {
    vi.mocked(api.post).mockResolvedValue(guessed("Teemo", 1));
    open();
    await waitFor(() => expect(userRequests()).toBe(1));
    noTutorial();
    await guess("Teemo");
    await screen.findByText("Released");
    expect(screen.queryByText("💡 Clues")).not.toBeInTheDocument();
    vi.mocked(api.post).mockResolvedValue(guessed("Zed", 2));
    await guess("Zed");
    expect(
      await screen.findByRole("button", { name: "Ability Clue (3 more)" }),
    ).toBeDisabled();
  });

  it("is asked about once, not every round", async () => {
    vi.mocked(api.post).mockResolvedValue(guessed("Teemo", 1, true));
    open();
    await waitFor(() => expect(userRequests()).toBe(1));
    await guess("Teemo");
    await userEvent.click(await screen.findByRole("button", { name: /Next/ }));
    await waitFor(() => expect(screen.queryByText("Released")).toBeNull());
    expect(userRequests()).toBe(1);
  });

  it("can open the tutorial from a link, also in the middle of a round", async () => {
    open("/?tutorial=1");
    await tutorial();
    await userEvent.click(screen.getByRole("button", { name: "Skip" }));
    noTutorial();
  });

  it("can play when the profile can't be loaded", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const load = vi.mocked(api.get).getMockImplementation();
    vi.mocked(api.get).mockImplementation((path, ...rest) =>
      path === "/user"
        ? Promise.reject(new Error("down"))
        : (load?.(path, ...rest) ?? Promise.reject(new Error("no mock"))),
    );
    open();
    await waitFor(() => expect(userRequests()).toBe(1));
    noTutorial();
    expect(screen.getByRole("combobox")).toBeInTheDocument();
  });
});
