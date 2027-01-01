import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import api from "../../utils/api";
import AbilitySpriteGame from "./AbilitySpriteGame";
import Game from "./Game";
import ItemGame from "./ItemGame";
import OldItemGame from "./OldItemGame";
import SplashArtGame from "./SplashArtGame";
import { renderWithStore } from "./testStore";

vi.mock("../../utils/api");

const renderGame = (game: ReactElement) =>
  renderWithStore(<MemoryRouter>{game}</MemoryRouter>);

const names = Array.from(
  { length: 17 },
  (_, i) => "Name" + String.fromCharCode(65 + i),
);

const championRow = (name: string) => [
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
];

const championResult = (name: string) => ({
  key: name,
  name,
  isCorrect: false,
});

const games = [
  {
    title: "champion",
    Component: Game,
    historyKey: "championGuessHistory",
    listUrl: "/champions",
    imageUrl: null,
    guessUrl: "/guess",
    rerollUrl: "/user/champion",
    threshold: 15,
    placeholder: "Type a champion's name",
    imageSrc: null,
    storedRow: championRow,
    response: (name: string, correct: boolean) => ({
      properties: championRow(name),
      correctGuess: correct,
      guessCount: 1,
    }),
  },
  {
    title: "splash",
    Component: SplashArtGame,
    historyKey: "skinGuessHistory",
    listUrl: "/champions",
    imageUrl: "/splash",
    guessUrl: "/splash",
    rerollUrl: "/user/splash",
    threshold: 15,
    placeholder: "Type a champion's name",
    imageSrc: "data:image/webp;base64,AAAA",
    storedRow: championResult,
    response: (name: string, correct: boolean) => ({
      championKey: name,
      // The splash endpoint leaves the name out of a correct answer.
      ...(correct ? {} : { name }),
      correctGuess: correct,
      guessCount: 1,
    }),
  },
  {
    title: "ability",
    Component: AbilitySpriteGame,
    historyKey: "abilityGuessHistory",
    listUrl: "/champions",
    imageUrl: "/ability",
    guessUrl: "/ability",
    rerollUrl: "/user/ability",
    threshold: 15,
    placeholder: "Type a champion's name",
    imageSrc: "data:image/webp;base64,AAAA",
    storedRow: championResult,
    response: (name: string, correct: boolean) => ({
      championKey: name,
      name,
      correctGuess: correct,
      guessCount: 1,
    }),
  },
  {
    title: "item",
    Component: ItemGame,
    historyKey: "itemGuessHistory",
    listUrl: "/items",
    imageUrl: "/item",
    guessUrl: "/item",
    rerollUrl: "/user/item",
    threshold: 10,
    placeholder: "Type an item's name",
    imageSrc: "data:image/webp;base64,AAAA",
    storedRow: (name: string) => ({
      itemId: names.indexOf(name),
      name,
      isCorrect: false,
    }),
    response: (name: string, correct: boolean) => ({
      itemId: names.indexOf(name),
      name,
      correctGuess: correct,
      guessCount: 1,
    }),
  },
  {
    title: "legacy item",
    Component: OldItemGame,
    historyKey: "oldItemGuessHistory",
    listUrl: "/oldItems",
    imageUrl: "/oldItem",
    guessUrl: "/oldItem",
    rerollUrl: "/user/oldItem",
    threshold: 10,
    placeholder: "Type an item's name",
    imageSrc: "data:image/webp;base64,AAAA",
    storedRow: (name: string) => ({ id: name, name, isCorrect: false }),
    response: (name: string, correct: boolean) => ({
      itemId: name,
      name,
      correctGuess: correct,
      guessCount: 1,
    }),
  },
];

const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

const listCalls = (url: string) =>
  vi.mocked(api.get).mock.calls.filter(([called]) => called === url).length;

describe.each(games)("$title game", (game) => {
  const rows = (name: string) =>
    screen
      .queryAllByAltText(name)
      .filter((img) => img.classList.contains("championData"));

  const stored = () =>
    JSON.parse(localStorage.getItem(game.historyKey) ?? "[]") as unknown[];

  const seed = (count: number) =>
    localStorage.setItem(
      game.historyKey,
      JSON.stringify(names.slice(0, count).map<unknown>(game.storedRow)),
    );

  const respond = (name: string, correct: boolean) =>
    vi.mocked(api.post).mockResolvedValue({
      data: { status: "success", ...game.response(name, correct) },
    });

  const select = async (
    user: ReturnType<typeof userEvent.setup>,
    name: string,
  ) => {
    await user.type(screen.getByRole("combobox"), name);
    await user.click(await screen.findByText(name, { selector: "span" }));
  };

  beforeEach(() => {
    localStorage.clear();
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === game.listUrl) {
        return Promise.resolve({
          data: {
            status: "success",
            champions: names.map((n) => ({ value: n, image: n })),
            items: names.map((n) => ({ value: n })),
          },
        });
      }
      if (url === game.imageUrl) {
        return Promise.resolve({
          data: { status: "success", result: "AAAA" },
        });
      }
      return Promise.resolve({ data: { status: "error" } });
    });
    vi.mocked(api.put).mockResolvedValue({ data: { status: "error" } });
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  it("loads the options and the image", async () => {
    const user = userEvent.setup();
    renderGame(<game.Component />);
    await flush();

    expect(screen.getByText(game.placeholder)).toBeInTheDocument();
    if (game.imageSrc) {
      expect(document.querySelector("img.rounded")).toHaveAttribute(
        "src",
        game.imageSrc,
      );
    }
    await user.type(screen.getByRole("combobox"), "Name");
    expect(screen.getByText("NameA", { selector: "span" })).toBeInTheDocument();
  });

  it("has one main heading and explains the game", async () => {
    renderGame(<game.Component />);
    await act(async () => {});

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 2, name: "How to play" }),
    ).toBeInTheDocument();
  });

  it("does not offer names that are already in the history", async () => {
    seed(1);
    const user = userEvent.setup();
    renderGame(<game.Component />);
    await flush();

    expect(rows("NameA")).toHaveLength(1);
    await user.type(screen.getByRole("combobox"), "Name");
    expect(screen.queryByText("NameA", { selector: "span" })).toBeNull();
    expect(screen.getByText("NameB", { selector: "span" })).toBeInTheDocument();
  });

  it("a wrong guess adds a row and stores it", async () => {
    respond("NameB", false);
    const user = userEvent.setup();
    renderGame(<game.Component />);

    await select(user, "NameB");
    await user.click(screen.getByRole("button", { name: "Guess" }));
    await flush();

    expect(vi.mocked(api.post).mock.calls[0]?.slice(0, 2)).toEqual([
      game.guessUrl,
      { guess: "NameB" },
    ]);
    expect(rows("NameB")).toHaveLength(1);
    expect(stored()).toHaveLength(1);
    expect(screen.queryByText("Victory!")).toBeNull();
  });

  it("a correct guess shows Victory, and Next starts a new round", async () => {
    respond("NameB", true);
    const user = userEvent.setup();
    renderGame(<game.Component />);

    await select(user, "NameB");
    await user.click(screen.getByRole("button", { name: "Guess" }));

    expect(await screen.findByText("Victory!")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "NameB" }),
    ).toBeInTheDocument();
    expect(screen.getByText("First try")).toBeInTheDocument();
    expect(stored()).toEqual([]);
    expect(localStorage.getItem("firstTriesPerDay")).not.toBeNull();

    await user.click(screen.getByRole("button", { name: "Play again" }));
    await waitFor(() => expect(screen.queryByText("Victory!")).toBeNull());
    await user.click(screen.getByRole("button", { name: "Next" }));
    await flush();

    expect(rows("NameB")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Guess" })).toBeInTheDocument();
    expect(listCalls(game.listUrl)).toBe(2);
    if (game.imageUrl) {
      expect(listCalls(game.imageUrl)).toBe(2);
    }
  });

  it("offers Reroll only from the threshold on", async () => {
    seed(game.threshold - 1);
    renderGame(<game.Component />);
    await flush();

    expect(screen.queryByRole("button", { name: "Reroll" })).toBeNull();
  });

  it("Reroll clears the history and asks the server for a new target", async () => {
    seed(game.threshold);
    const user = userEvent.setup();
    renderGame(<game.Component />);
    await flush();

    await user.click(screen.getByRole("button", { name: "Reroll" }));
    await flush();

    expect(vi.mocked(api.put).mock.calls[0]?.[0]).toBe(game.rerollUrl);
    expect(stored()).toEqual([]);
  });
});
