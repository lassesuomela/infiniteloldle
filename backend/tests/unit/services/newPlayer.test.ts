import { readHelpTestStart } from "../../../configs/newPlayerHelp";
import { getsHelp, newPlayerHelp } from "../../../services/players/newPlayer";

const player = {
  id: 8,
  score: 0,
  prestige: 0,
  timestamp: "2/3/2027",
};

beforeEach(() => {
  process.env["NEW_PLAYER_HELP_SINCE"] = "2027-02-03";
});

afterEach(() => {
  delete process.env["NEW_PLAYER_HELP_SINCE"];
});

describe("getsHelp", () => {
  it("helps a new player in the helped half", () => {
    expect(getsHelp(player)).toBe(true);
    expect(getsHelp({ ...player, timestamp: "11/12/2027" })).toBe(true);
    expect(newPlayerHelp(player)).toEqual({
      clues: { abilityClueThreshold: 2, splashClueThreshold: 5 },
    });
  });

  it.each([
    ["in the other half", { id: 9 }],
    ["who has solved something", { score: 1 }],
    ["on a later prestige", { prestige: 1 }],
    ["who signed up before the test", { timestamp: "2/2/2027" }],
    ["from an earlier year", { timestamp: "12/31/2026" }],
  ])("leaves the game as it was for a player %s", (_, change) => {
    expect(getsHelp({ ...player, ...change })).toBe(false);
    expect(newPlayerHelp({ ...player, ...change })).toBeNull();
  });

  it.each([undefined, "", "soon", "2027-13-45", "3.2.2027"])(
    "helps nobody when the start is %j",
    (start) => {
      if (start === undefined) delete process.env["NEW_PLAYER_HELP_SINCE"];
      else process.env["NEW_PLAYER_HELP_SINCE"] = start;
      expect(readHelpTestStart(process.env)).toBeNull();
      expect(getsHelp(player)).toBe(false);
    },
  );
});
