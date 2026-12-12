import { describe, expect, it } from "vitest";
import { toChampionOptions } from "./championOptions";

const mixedBody = [
  { value: "Zed", image: "Zed" },
  { value: null, image: "X" },
  { value: "Ahri", image: null },
  { value: "Annie", image: "Annie" },
];

describe("toChampionOptions", () => {
  it("drops entries with a null value or image and sorts the rest by name", () => {
    expect(toChampionOptions(mixedBody, [])).toEqual([
      { value: "Annie", label: "Annie", image: "Annie" },
      { value: "Zed", label: "Zed", image: "Zed" },
    ]);
  });

  it("uses the champion name as the label", () => {
    const options = toChampionOptions(
      [
        { value: "MonkeyKing", image: "MonkeyKing" },
        { value: "Aatrox", image: "Aatrox" },
      ],
      [],
    );

    expect(options).toHaveLength(2);
    for (const option of options) {
      expect(option.label).toBe(option.value);
    }
  });

  it("excludes champions that are already in the guess history", () => {
    expect(toChampionOptions(mixedBody, ["Zed"])).toEqual([
      { value: "Annie", label: "Annie", image: "Annie" },
    ]);
    expect(
      toChampionOptions(
        [
          { value: "Garen", image: "Garen" },
          { value: "Lux", image: "Lux" },
          { value: "Darius", image: "Darius" },
          { value: "Ahri", image: "Ahri" },
        ],
        ["Lux", "Ahri"],
      ),
    ).toEqual([
      { value: "Darius", label: "Darius", image: "Darius" },
      { value: "Garen", label: "Garen", image: "Garen" },
    ]);
  });

  it("returns no options when every entry is null or already guessed", () => {
    expect(
      toChampionOptions(
        [
          { value: null, image: null },
          { value: "Zed", image: "Zed" },
        ],
        ["Zed"],
      ),
    ).toEqual([]);
    expect(toChampionOptions([], [])).toEqual([]);
  });
});
