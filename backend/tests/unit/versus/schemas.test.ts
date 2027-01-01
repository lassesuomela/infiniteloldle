import {
  chatBody,
  kickBody,
  noBody,
  roomCodeBody,
  settingsBody,
  startBody,
  versusGuessBody,
} from "../../../schemas/versus";

const ok =
  (schema: { safeParse: (v: unknown) => { success: boolean } }) =>
  (value: unknown) =>
    schema.safeParse(value).success;

describe("versus payload schemas", () => {
  it("normalises a typed or pasted room code", () => {
    expect(roomCodeBody.parse({ code: " qx7k 2m9p " })).toEqual({
      code: "QX7K2M9P",
    });
  });

  it.each([
    undefined,
    {},
    { code: 5 },
    { code: "SHORT" },
    { code: "A".repeat(500) },
    { code: "QX7K-2M9" },
  ])("rejects the room code payload %p", (value) => {
    expect(ok(roomCodeBody)(value)).toBe(false);
  });

  it("accepts a partial settings change", () => {
    expect(ok(settingsBody)({ settings: { rounds: 3 } })).toBe(true);
    expect(ok(settingsBody)({ settings: { timeLimitSec: null } })).toBe(true);
    expect(
      ok(settingsBody)({ settings: { modes: ["oldItem", "champion"] } }),
    ).toBe(true);
  });

  it.each([
    { monochrome: true },
    { flipped: false },
    { simpleResource: true },
    { blur: "blocky" },
    { blur: "smooth", monochrome: false },
  ])("accepts the modifier change %p", (settings) => {
    expect(ok(settingsBody)({ settings })).toBe(true);
  });

  it.each([30, 60, 90, 120, 180])("accepts a %i s time limit", (seconds) => {
    expect(ok(settingsBody)({ settings: { timeLimitSec: seconds } })).toBe(
      true,
    );
  });

  it.each([
    { maxPlayers: 1 },
    { maxPlayers: 11 },
    { rounds: 0 },
    { rounds: 11 },
    { rounds: 2.5 },
    { rounds: "3" },
    { modes: [] },
    { modes: ["legacy_item"] },
    { modes: ["item", "item"] },
    { timeLimitSec: 45 },
    { scoring: "fast" },
    { monochrome: "yes" },
    { flipped: 1 },
    { simpleResource: null },
    { blur: "pixelated" },
    { blur: true },
  ])("rejects the settings %p", (settings) => {
    expect(ok(settingsBody)({ settings })).toBe(false);
  });

  it("trims guesses and chat messages and bounds their length", () => {
    expect(versusGuessBody.parse({ guess: " Ahri " })).toEqual({
      guess: "Ahri",
    });
    expect(chatBody.parse({ text: " gl " })).toEqual({ text: "gl" });
    for (const value of [
      { guess: "  " },
      { guess: 7 },
      { guess: "a".repeat(61) },
    ]) {
      expect(ok(versusGuessBody)(value)).toBe(false);
    }
    expect(ok(chatBody)({ text: "a".repeat(201) })).toBe(false);
    expect(ok(chatBody)({ text: "" })).toBe(false);
  });

  it("checks ids and flags", () => {
    expect(ok(kickBody)({ playerId: 3 })).toBe(true);
    expect(ok(kickBody)({ playerId: "3" })).toBe(false);
    expect(ok(startBody)({})).toBe(true);
    expect(ok(startBody)({ force: "yes" })).toBe(false);
    expect(ok(noBody)({})).toBe(true);
    expect(ok(noBody)("text")).toBe(false);
  });
});
