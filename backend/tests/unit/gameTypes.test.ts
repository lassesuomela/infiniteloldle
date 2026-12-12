import { GameTypes, RoundStatuses } from "../../models/v2/gameTracking";

jest.mock("../../generated/prisma", () => ({
  PrismaClient: jest.fn(() => ({})),
}));

describe("gameTracking constants", () => {
  it("GameTypes and RoundStatuses keep their stored string values", () => {
    expect(GameTypes).toEqual({
      champion: "champion",
      splash: "splash",
      item: "item",
      oldItem: "oldItem",
      ability: "ability",
    });
    expect(RoundStatuses).toEqual({
      inProgress: "in_progress",
      solved: "solved",
      gaveUp: "gave_up",
      abandoned: "abandoned",
    });
  });
});
