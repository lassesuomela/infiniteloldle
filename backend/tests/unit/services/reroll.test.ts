import redisCache from "../../../cache/cache";
import { logger } from "../../../configs/logger";
import * as gameTracking from "../../../models/v2/gameTracking";
import * as skin from "../../../models/v2/skin";
import * as userV2 from "../../../models/v2/user";
import {
  abilityProgress,
  championProgress,
  itemProgress,
  oldItemProgress,
  splashProgress,
} from "../../../services/modes/progress";
import type { Progress } from "../../../services/modes/types";
import { rerollTarget } from "../../../services/reroll";
import { txFixture, userFixture } from "../../helpers/fixtures";

jest.mock("../../../cache/cache");
jest.mock("../../../models/v2/gameTracking");
jest.mock("../../../models/v2/skin");
jest.mock("../../../models/v2/user");

const tracking = jest.mocked(gameTracking);
const users = jest.mocked(userV2);
const redis = jest.mocked(redisCache);

const solvedEverything = (progress: Progress): Progress => ({
  ...progress,
  allIds: async () => [1],
  solvedIds: async () => [1],
});

const lockAs = (current: ReturnType<typeof userFixture>) =>
  users.withLockedUser.mockImplementation(async (_id, work) =>
    work(txFixture, current),
  );

beforeEach(() => jest.resetAllMocks());

describe("rerollTarget", () => {
  it.each([
    ["champion", championProgress],
    ["splash", splashProgress],
    ["item", itemProgress],
    ["oldItem", oldItemProgress],
    ["ability", abilityProgress],
  ])("changes no %s round when every target is solved", async (_, progress) => {
    await expect(
      rerollTarget(solvedEverything(progress), userFixture()),
    ).rejects.toThrow("No unsolved target left");
    expect(tracking.markCurrentRoundAsGaveUp).not.toHaveBeenCalled();
    expect(users.updateById).not.toHaveBeenCalled();
    expect(redis.delete).not.toHaveBeenCalled();
  });

  it("logs the champion id when the next champion has no skins", async () => {
    const error = jest
      .spyOn(logger, "error")
      .mockImplementation(() => undefined);
    jest.mocked(skin).findByChampionId.mockResolvedValue([]);
    const progress: Progress = {
      ...splashProgress,
      allIds: async () => [9],
      solvedIds: async () => [],
    };

    await expect(rerollTarget(progress, userFixture())).rejects.toThrow(
      "No skins found for this champion",
    );
    expect(error).toHaveBeenCalledWith(
      { championId: 9 },
      "No skins found for champion",
    );
    expect(tracking.markCurrentRoundAsGaveUp).not.toHaveBeenCalled();
  });

  it("moves to another target when the current one is drawn", async () => {
    const random = jest.spyOn(Math, "random").mockReturnValue(0);
    const progress: Progress = {
      ...itemProgress,
      allIds: async () => [1, 2],
      solvedIds: async () => [],
    };
    const user = userFixture({ currentItemId: 1 });

    lockAs(user);
    await rerollTarget(progress, user);
    random.mockRestore();

    expect(users.updateById).toHaveBeenCalledWith(
      user.id,
      {
        currentItemId: 2,
      },
      txFixture,
    );
  });

  it("keeps the current target when no other is unsolved", async () => {
    const progress: Progress = {
      ...itemProgress,
      allIds: async () => [1],
      solvedIds: async () => [],
    };
    const user = userFixture({ currentItemId: 1 });

    lockAs(user);
    await rerollTarget(progress, user);

    expect(users.updateById).toHaveBeenCalledWith(
      user.id,
      {
        currentItemId: 1,
      },
      txFixture,
    );
  });

  it("changes nothing when the round ended in the meantime", async () => {
    const progress: Progress = {
      ...itemProgress,
      allIds: async () => [1, 2, 3],
      solvedIds: async () => [],
    };
    lockAs(userFixture({ currentItemId: 2 }));

    await rerollTarget(progress, userFixture({ currentItemId: 1 }));

    expect(tracking.markCurrentRoundAsGaveUp).not.toHaveBeenCalled();
    expect(users.updateById).not.toHaveBeenCalled();
    expect(tracking.startRound).not.toHaveBeenCalled();
    expect(redis.delete).not.toHaveBeenCalled();
  });
});
