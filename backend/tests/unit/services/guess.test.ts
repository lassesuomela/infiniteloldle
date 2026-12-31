import redisCache from "../../../cache/cache";
import { logger } from "../../../configs/logger";
import * as ability from "../../../models/v2/ability";
import * as championV2 from "../../../models/v2/champion";
import * as gameTracking from "../../../models/v2/gameTracking";
import * as itemV2 from "../../../models/v2/item";
import * as oldItemV2 from "../../../models/v2/oldItem";
import * as skin from "../../../models/v2/skin";
import * as userV2 from "../../../models/v2/user";
import { GameError } from "../../../services/errors";
import { submitGuess } from "../../../services/guess";
import { abilityMode } from "../../../services/modes/ability";
import { championMode } from "../../../services/modes/champion";
import { itemMode } from "../../../services/modes/item";
import { oldItemMode } from "../../../services/modes/oldItem";
import { splashMode } from "../../../services/modes/splash";
import {
  championFixture,
  txFixture,
  userFixture,
} from "../../helpers/fixtures";

jest.mock("../../../cache/cache");
jest.mock("../../../models/v2/ability");
jest.mock("../../../models/v2/champion");
jest.mock("../../../models/v2/gameTracking");
jest.mock("../../../models/v2/item");
jest.mock("../../../models/v2/oldItem");
jest.mock("../../../models/v2/skin");
jest.mock("../../../models/v2/user");

const champs = jest.mocked(championV2);
const users = jest.mocked(userV2);
const tracking = jest.mocked(gameTracking);
const redis = jest.mocked(redisCache);

const garen = championFixture({ id: 2, name: "Garen", championKey: "Garen" });
let debug: jest.SpyInstance;

beforeEach(() => {
  jest.resetAllMocks();
  debug = jest.spyOn(logger, "debug").mockImplementation(() => undefined);
  jest.spyOn(logger, "error").mockImplementation(() => undefined);
  redis.getGuessCount.mockResolvedValue(1);
  champs.findById.mockResolvedValue(championFixture());
  champs.findByName.mockImplementation(async (name) =>
    name === "Ahri" ? championFixture() : name === "Garen" ? garen : null,
  );
  champs.findAllIds.mockResolvedValue([1, 2]);
  users.getSolvedChampionIds.mockResolvedValue([]);
  users.withLockedUser.mockImplementation(async (_id, work) =>
    work(txFixture, userFixture()),
  );
});

const expectNothingSaved = () => {
  expect(users.addSolvedChampion).not.toHaveBeenCalled();
  expect(users.updateById).not.toHaveBeenCalled();
  expect(tracking.startRound).not.toHaveBeenCalled();
};

const comparedFields = [
  "position",
  "rangeType",
  "region",
  "genre",
  "damageType",
] as const;

describe("submitGuess", () => {
  it.each(comparedFields)(
    "fails when the guessed champion has no %s",
    async (field) => {
      champs.findByName.mockResolvedValue(
        championFixture({ id: 2, [field]: null }),
      );

      await expect(
        submitGuess(championMode, userFixture(), "Garen"),
      ).rejects.toThrow(`Missing ${field}`);
      expectNothingSaved();
    },
  );

  it.each(comparedFields)(
    "solves nothing when the target has no %s",
    async (field) => {
      champs.findById.mockResolvedValue(championFixture({ [field]: null }));

      await expect(
        submitGuess(championMode, userFixture(), "Ahri"),
      ).rejects.toThrow(`Missing ${field}`);
      expectNothingSaved();
    },
  );

  it("changes no user when the pool is empty", async () => {
    champs.findAllIds.mockResolvedValue([]);

    await expect(
      submitGuess(championMode, userFixture(), "Ahri"),
    ).rejects.toThrow("No unsolved target available");
    expect(users.updateById).not.toHaveBeenCalled();
    expect(tracking.startRound).not.toHaveBeenCalled();
  });

  it("does not mark an already solved champion twice", async () => {
    users.getSolvedChampionIds.mockResolvedValue([1]);

    await submitGuess(championMode, userFixture(), "Ahri");

    expect(users.addSolvedChampion).not.toHaveBeenCalled();
  });

  it.each(["Ahri", "Garen"])(
    "neither counts nor saves %s when the round ended in the meantime",
    async (guess) => {
      users.withLockedUser.mockImplementation(async (_id, work) =>
        work(txFixture, userFixture({ currentChampion: 2 })),
      );
      tracking.getRoundGuessCount.mockResolvedValue(4);

      await expect(
        submitGuess(championMode, userFixture(), guess),
      ).resolves.toMatchObject({
        status: "success",
        correctGuess: guess === "Ahri",
        guessCount: 4,
      });
      expect(redis.increment).not.toHaveBeenCalled();
      expect(redis.delete).not.toHaveBeenCalled();
      expect(tracking.recordGuess).not.toHaveBeenCalled();
      expectNothingSaved();
    },
  );

  it.each([
    [false, "Garen", 2],
    [true, "Ahri", 1],
  ])("logs correct %s after recording", async (correct, guess, guessId) => {
    await submitGuess(championMode, userFixture(), guess);

    expect(debug).toHaveBeenCalledWith(
      {
        game: "champion",
        userId: 7,
        guess,
        guessId,
        target: "Ahri",
        targetId: 1,
        targetVariantId: undefined,
        correct,
      },
      "Guess evaluated",
    );
    expect(tracking.recordGuess.mock.invocationCallOrder[0]).toBeLessThan(
      debug.mock.invocationCallOrder[0] ?? 0,
    );
    expect(JSON.stringify(debug.mock.calls)).not.toContain("token-abc");
  });

  it("neither counts, records nor logs an unknown name", async () => {
    await expect(
      submitGuess(championMode, userFixture(), "Nobody"),
    ).rejects.toThrow(GameError);
    expect(redis.increment).not.toHaveBeenCalled();
    expect(tracking.recordGuess).not.toHaveBeenCalled();
    expect(debug).not.toHaveBeenCalled();
  });

  it.each([
    ["champion", championMode],
    ["splash", splashMode],
    ["ability", abilityMode],
    ["item", itemMode],
    ["oldItem", oldItemMode],
  ])("does not log a %s guess that could not be recorded", async (_, mode) => {
    jest.mocked(skin).findById.mockResolvedValue({
      id: 40,
      name: "s",
      champion: championFixture(),
    } as never);
    jest.mocked(ability).findById.mockResolvedValue({
      id: 5,
      champion: championFixture(),
    } as never);
    const item = { id: 1, itemId: 1, name: "Ahri" } as never;
    jest.mocked(itemV2).findByItemId.mockResolvedValue(item);
    jest.mocked(itemV2).findByName.mockResolvedValue(item);
    jest.mocked(oldItemV2).findById.mockResolvedValue(item);
    jest.mocked(oldItemV2).findByName.mockResolvedValue(item);
    jest.mocked(skin).findByChampionId.mockResolvedValue([{ id: 41 }] as never);
    jest.mocked(ability).findAllIds.mockResolvedValue([5, 6]);
    jest.mocked(itemV2).findAllItemIds.mockResolvedValue([1, 2]);
    jest.mocked(oldItemV2).findAllIds.mockResolvedValue([1, 2]);
    users.getSolvedSplashChampionIds.mockResolvedValue([]);
    users.getSolvedAbilityIds.mockResolvedValue([]);
    users.getSolvedItemIds.mockResolvedValue([]);
    users.getSolvedOldItemIds.mockResolvedValue([]);
    tracking.recordGuess.mockRejectedValue(new Error("down"));

    await expect(
      submitGuess<object>(mode, userFixture(), "Ahri"),
    ).rejects.toThrow("down");
    expect(debug).not.toHaveBeenCalled();
  });

  it.each([
    ["User has no current splash", splashMode, { currentSplashSkinId: null }],
    ["User has no current ability", abilityMode, { currentAbilityId: null }],
    ["User has no current item", itemMode, { currentItemId: null }],
    ["User has no current item", oldItemMode, { currentOldItemId: null }],
  ])("fails with %s without counting", async (message, mode, overrides) => {
    await expect(
      submitGuess<object>(mode, userFixture(overrides), "Ahri"),
    ).rejects.toThrow(message);
    expect(redis.increment).not.toHaveBeenCalled();
  });

  it("does not record an ability whose champion has no name", async () => {
    jest.mocked(ability).findById.mockResolvedValue({
      id: 5,
      champion: championFixture({ name: null }),
    } as never);

    await expect(
      submitGuess(abilityMode, userFixture(), "Ahri"),
    ).rejects.toThrow("Missing champion name");
    expect(tracking.recordGuess).not.toHaveBeenCalled();
  });
});
