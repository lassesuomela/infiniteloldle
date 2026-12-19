import * as clueController from "../../controllers/clueController";
import * as guessController from "../../controllers/guessController";
import * as rerollController from "../../controllers/rerollController";
import * as spriteController from "../../controllers/spriteController";
import redisCache from "../../cache/cache";

jest.mock("../../cache/cache");

const handlers = Object.entries({
  ...guessController,
  ...rerollController,
  getChampionSplashClue: clueController.getChampionSplashClue,
  getChampionAbilityClue: clueController.getChampionAbilityClue,
  getSplashAbilityClue: clueController.getSplashAbilityClue,
  getAbilitySplashClue: clueController.getAbilitySplashClue,
  getSplash: spriteController.getSplash,
  getAbility: spriteController.getAbility,
});

describe.each(handlers)("%s", (_, handler) => {
  it("refuses to run without the authUser middleware", async () => {
    const res = { json: jest.fn(), set: jest.fn() };

    await expect(
      handler({ body: { guess: "Ahri" } } as never, res as never),
    ).rejects.toThrow("authUser middleware did not run");
    expect(res.json).not.toHaveBeenCalled();
    expect(jest.mocked(redisCache).getGuessCount).not.toHaveBeenCalled();
  });
});
