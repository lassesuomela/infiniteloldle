import * as clueController from "../../controllers/clueController";
import * as guessController from "../../controllers/guessController";
import * as rerollController from "../../controllers/rerollController";
import * as spriteController from "../../controllers/spriteController";
import * as userController from "../../controllers/userController";
import * as userV2 from "../../models/v2/user";
import redisCache from "../../cache/cache";

jest.mock("../../cache/cache");
jest.mock("../../models/v2/user");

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

describe.each(
  Object.entries({
    getUser: userController.getUser,
    updateNickname: userController.updateNickname,
    updateCountry: userController.updateCountry,
    deleteUser: userController.deleteUser,
    getItem: spriteController.getItem,
    getOldItem: spriteController.getOldItem,
  }),
)("%s", (_, handler) => {
  it("refuses to run without the token middleware", async () => {
    const res = { json: jest.fn(), set: jest.fn(), status: jest.fn() };
    const req = { body: { nickname: "x" }, get: jest.fn() };

    await expect(handler(req as never, res as never)).rejects.toThrow(
      "token middleware did not run",
    );
    expect(res.json).not.toHaveBeenCalled();
    const repos = Object.values(jest.mocked(userV2)).filter(
      (value) => typeof value === "function",
    );
    for (const repo of repos) {
      expect(repo).not.toHaveBeenCalled();
    }
  });
});
