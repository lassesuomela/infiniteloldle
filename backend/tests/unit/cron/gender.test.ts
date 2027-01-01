import { genderFromBiography } from "../../../cron/scripts/utils/gender";

describe("genderFromBiography", () => {
  it.each([
    ["male", "<p>He took his sword.</p>", "Him", 1],
    ["female", "<p>She took her sword.</p>", "Hers", 2],
    ["a tie", "He met her.", "", 3],
    // Cho'Gath and Nocturne are seeded as 3.
    ["no pronouns", "The beast hungers.", "It feeds.", 3],
  ])("answers for %s", (_name, full, short, expected) => {
    expect(genderFromBiography({ full, short })).toBe(expected);
  });

  it("trusts the short text when the long one is about someone else too", () => {
    expect(
      genderFromBiography({ full: "He he he his him she", short: "She" }),
    ).toBe(2);
  });

  it("does not count pronouns inside other words", () => {
    expect(
      genderFromBiography({ full: "The shell there. She", short: "" }),
    ).toBe(2);
  });
});
