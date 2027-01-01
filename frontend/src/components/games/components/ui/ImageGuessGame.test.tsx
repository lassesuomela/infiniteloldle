import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithStore } from "../../testStore";
import ImageGuessGame, { type ImageGuessGameConfig } from "./ImageGuessGame";

type Row = { name: string };

const rows: Row[] = [];
const config: ImageGuessGameConfig<Row, { value: string; label: string }> = {
  heading: "Guess the thing",
  image: { containerId: "thingContainer", id: "thing", alt: "Thing" },
  rerollType: "item",
  rerollThreshold: 5,
  history: {
    get: () => [...rows],
    add: (row) => {
      rows.push(row);
    },
    clear: () => {
      rows.length = 0;
    },
  },
  getRowName: (row) => row.name,
  fetchImage: () => Promise.resolve("/thing.webp"),
  fetchOptions: () => Promise.resolve([{ value: "Cup", label: "Cup" }]),
  submitGuess: (name) =>
    Promise.resolve({ row: { name }, isCorrect: true, guessCount: 1 }),
  selectProps: { placeholder: "Type a thing" },
  renderRow: (row) => <p key={row.name}>row {row.name}</p>,
  getVictory: (row) => ({ name: row.name, imageSrc: "/won.webp" }),
};

describe("ImageGuessGame", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  it("builds a playable game from a config alone", async () => {
    const user = userEvent.setup();
    renderWithStore(
      <MemoryRouter>
        <ImageGuessGame config={config} />
      </MemoryRouter>,
    );
    await act(async () => {});

    expect(
      screen.getByRole("heading", { name: "Guess the thing" }),
    ).toBeInTheDocument();
    expect(screen.getByAltText("Thing")).toHaveAttribute("src", "/thing.webp");

    await user.type(screen.getByRole("combobox"), "Cup");
    await user.click(screen.getByText("Cup"));
    await user.click(screen.getByRole("button", { name: "Guess" }));

    expect(await screen.findByText("Victory!")).toBeInTheDocument();
    expect(screen.getByText("row Cup")).toBeInTheDocument();
    expect(screen.getByAltText("Cup")).toHaveAttribute("src", "/won.webp");
  });
});
