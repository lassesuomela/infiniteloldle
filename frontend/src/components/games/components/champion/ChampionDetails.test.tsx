import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ChampionDetails from "./ChampionDetails";

const props = {
  championKey: "Ahri",
  name: "Ahri",
  gender: 2,
  genre: "Mage,Assassin",
  resource: "Energy",
  rangeTypes: "Ranged",
  positions: "Middle",
  releaseYear: "2011",
  regions: "Ionia,Shurima",
  damageType: "Magic",
  similarites: {
    sameGender: true,
    sameResource: false,
    sameRangeType: "partial",
    sameGenre: false,
    samePosition: true,
    sameReleaseYear: "<",
    sameRegion: "partial",
    sameDamageType: false,
  },
  isColorBlindMode: false,
  hideResource: false,
} as const;

const cells = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("div.championData"));

describe("ChampionDetails", () => {
  it("colours each cell by its comparison, in column order", () => {
    const { container } = render(<ChampionDetails {...props} />);
    expect(cells(container).map((cell) => cell.classList.item(2))).toEqual([
      "correct",
      "incorrect",
      "partial",
      "incorrect",
      "correct",
      "incorrect-less",
      "partial",
      "incorrect",
    ]);
  });

  it.each([
    ["<", "▼, the answer came out earlier"],
    [">", "▲, the answer came out later"],
    ["=", ""],
  ] as const)("marks the release year %s with '%s'", (match, text) => {
    const { container } = render(
      <ChampionDetails
        {...props}
        similarites={{ ...props.similarites, sameReleaseYear: match }}
      />,
    );
    expect(container.querySelector("#released")?.textContent).toBe(
      `2011${text}`,
    );
  });

  it("keeps the column widths and ids", () => {
    const { container } = render(<ChampionDetails {...props} />);
    expect(
      cells(container).map((cell) => [cell.classList.item(0), cell.id]),
    ).toEqual([
      ["col-1", "gender"],
      ["col-1", "resource"],
      ["col-1", "range"],
      ["col-2", "genre"],
      ["col-2", "position"],
      ["col-1", "released"],
      ["col-2", "region"],
      ["col-1", "region"],
    ]);
  });

  it("formats the values", () => {
    const { container } = render(<ChampionDetails {...props} hideResource />);
    expect(cells(container).map((cell) => cell.textContent)).toEqual([
      "Female",
      "Manaless",
      "Ranged",
      "Mage Assassin",
      "Middle",
      "2011▼, the answer came out earlier",
      "Ionia\nShurima",
      "Magic",
    ]);
  });
});
