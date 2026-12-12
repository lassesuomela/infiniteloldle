import { GuessCountKeys } from "../../helpers/redisKeys";

describe("GuessCountKeys", () => {
  it("GuessCountKeys keeps the existing key format for every game type", () => {
    expect(GuessCountKeys.champion(42)).toBe("userId:42:champion:guessCount");
    expect(GuessCountKeys.splash(42)).toBe("userId:42:splash:guessCount");
    expect(GuessCountKeys.item(42)).toBe("userId:42:item:guessCount");
    expect(GuessCountKeys.oldItem(42)).toBe("userId:42:oldItem:guessCount");
    expect(GuessCountKeys.ability(42)).toBe("userId:42:ability:guessCount");
  });
});
