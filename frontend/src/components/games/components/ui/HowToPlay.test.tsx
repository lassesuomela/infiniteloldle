import { cleanup, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { toggleColorBlind } from "../../../../store/colorBlindSlice";
import type { RerollType } from "../../../../utils/reroll";
import { createTestStore, renderWithStore } from "../../testStore";
import HowToPlay from "./HowToPlay";

const show = (mode: RerollType, store = createTestStore()) =>
  renderWithStore(
    <MemoryRouter>
      <HowToPlay mode={mode} />
    </MemoryRouter>,
    store,
  );

const modes: { mode: RerollType; path: string; text: RegExp }[] = [
  {
    mode: "champion",
    path: "/",
    text: /An ability clue unlocks after 5 guesses and a splash art clue after 12\./,
  },
  {
    mode: "splash",
    path: "/game/splash",
    text: /an ability clue unlocks after 8 guesses\./,
  },
  {
    mode: "ability",
    path: "/game/ability",
    text: /a splash art clue unlocks after 8 guesses\./,
  },
  { mode: "item", path: "/game/item", text: /from its blurred icon\./ },
  {
    mode: "oldItem",
    path: "/game/item/legacy",
    text: /no longer in League of Legends/,
  },
];

describe("HowToPlay", () => {
  afterEach(cleanup);

  it.each(modes)("explains $mode", ({ mode, text }) => {
    show(mode);

    expect(
      screen.getByRole("heading", { level: 2, name: "How to play" }),
    ).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it.each(modes)("links $mode to every other mode", ({ mode, path }) => {
    show(mode);

    const links = screen
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"));
    const others = modes.map((other) => other.path).filter((p) => p !== path);
    expect(links).toEqual([...others, "/game/versus"]);
  });

  it("names the colours the player sees", () => {
    const store = createTestStore();
    show("champion", store);
    expect(screen.getByText(/red is wrong/)).toBeInTheDocument();
    cleanup();

    store.dispatch(toggleColorBlind());
    show("champion", store);
    expect(screen.getByText(/purple is wrong/)).toBeInTheDocument();
  });
});
