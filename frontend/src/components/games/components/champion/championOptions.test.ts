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
    expect(toChampionOptions(mixedBody)).toEqual([
      { value: "Annie", label: "Annie", image: "Annie" },
      { value: "Zed", label: "Zed", image: "Zed" },
    ]);
  });

  it("uses the champion name as the label", () => {
    const options = toChampionOptions([
      { value: "MonkeyKing", image: "MonkeyKing" },
      { value: "Aatrox", image: "Aatrox" },
    ]);

    expect(options).toHaveLength(2);
    for (const option of options) {
      expect(option.label).toBe(option.value);
    }
  });

  it("returns no options when every entry is null", () => {
    expect(toChampionOptions([{ value: null, image: null }])).toEqual([]);
    expect(toChampionOptions([])).toEqual([]);
  });
});
