import { GuessCountKeys, VersusKeys } from "../../helpers/redisKeys";

describe("GuessCountKeys", () => {
  it("GuessCountKeys keeps the existing key format for every game type", () => {
    expect(GuessCountKeys.champion(42)).toBe("userId:42:champion:guessCount");
    expect(GuessCountKeys.splash(42)).toBe("userId:42:splash:guessCount");
    expect(GuessCountKeys.item(42)).toBe("userId:42:item:guessCount");
    expect(GuessCountKeys.oldItem(42)).toBe("userId:42:oldItem:guessCount");
    expect(GuessCountKeys.ability(42)).toBe("userId:42:ability:guessCount");
  });
});

describe("VersusKeys", () => {
  it("names a room snapshot and the index of rooms", () => {
    expect(VersusKeys.room("QX7K2M9P")).toBe("versus:room:QX7K2M9P");
    expect(VersusKeys.rooms).toBe("versus:rooms");
  });

  it("names the statistics value", () => {
    expect(VersusKeys.stats).toBe("versus:stats");
  });
});
