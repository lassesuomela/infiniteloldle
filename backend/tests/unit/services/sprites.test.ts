import { promises as fsp } from "fs";
import { logger } from "../../../configs/logger";
import * as cache from "../../../middleware/cache";
import * as ability from "../../../models/v2/ability";
import * as gameTracking from "../../../models/v2/gameTracking";
import * as itemV2 from "../../../models/v2/item";
import * as oldItemV2 from "../../../models/v2/oldItem";
import * as userV2 from "../../../models/v2/user";
import {
  getCurrentItemSprite,
  getCurrentOldItemSprite,
} from "../../../services/currentItem";
import { GameError, NotFoundError } from "../../../services/errors";
import { getAbilitySprite } from "../../../services/sprites";
import { userFixture } from "../../helpers/fixtures";

jest.mock("../../../middleware/cache");
jest.mock("../../../models/v2/ability");
jest.mock("../../../models/v2/gameTracking");
jest.mock("../../../models/v2/item");
jest.mock("../../../models/v2/oldItem");
jest.mock("../../../models/v2/user");

const users = jest.mocked(userV2);
const abilities = jest.mocked(ability);
const nodeCache = jest.mocked(cache);

beforeEach(() => {
  jest.restoreAllMocks();
  jest.resetAllMocks();
});

describe("getAbilitySprite", () => {
  it("assigns no ability when there are none", async () => {
    abilities.findAllIds.mockResolvedValue([]);

    await expect(
      getAbilitySprite(userFixture({ currentAbilityId: null })),
    ).rejects.toThrow("No abilities available");
    expect(users.updateById).not.toHaveBeenCalled();
    expect(jest.mocked(gameTracking).startRound).not.toHaveBeenCalled();
  });

  it("reads the sprite from disk and caches it for 6 hours", async () => {
    abilities.findById.mockResolvedValue({
      key: "Q",
      champion: { championKey: "Ahri" },
    } as never);
    jest.spyOn(fsp, "readFile").mockResolvedValue(Buffer.from("img") as never);

    await expect(getAbilitySprite(userFixture())).resolves.toEqual({
      value: Buffer.from("img").toString("base64"),
      hit: false,
    });
    expect(nodeCache.changeTTL).toHaveBeenCalledWith("Ahri_Q.webp", 21600);
  });
});

describe("current item", () => {
  it.each([
    ["getCurrentItemSprite", getCurrentItemSprite],
    ["getCurrentOldItemSprite", getCurrentOldItemSprite],
  ])("%s answers not found for an unknown token", async (_, read) => {
    users.findByToken.mockResolvedValue(null);

    await expect(read("")).rejects.toThrow(
      new GameError("Item was not found for that token"),
    );
    expect(jest.mocked(itemV2).findByItemId).not.toHaveBeenCalled();
    expect(jest.mocked(oldItemV2).findById).not.toHaveBeenCalled();
  });

  it("logs a missing item image", async () => {
    const error = jest
      .spyOn(logger, "error")
      .mockImplementation(() => undefined);
    users.findByToken.mockResolvedValue(userFixture());
    jest
      .mocked(itemV2)
      .findByItemId.mockResolvedValue({ id: 1, itemId: 0, name: "Boots" });

    await expect(getCurrentItemSprite("token")).rejects.toThrow(
      new NotFoundError("File not found"),
    );
    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ imageName: "0.webp" }),
      "Item image is missing",
    );
  });

  it("logs a missing old item image", async () => {
    const error = jest
      .spyOn(logger, "error")
      .mockImplementation(() => undefined);
    users.findByToken.mockResolvedValue(userFixture());
    jest.mocked(oldItemV2).findById.mockResolvedValue({
      id: 12,
      name: "Atma",
      old_item_key: "nothing-here",
    });

    await expect(getCurrentOldItemSprite("token")).rejects.toThrow(
      NotFoundError,
    );
    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ imageName: "nothing-here.webp" }),
      "Old item image is missing",
    );
  });
});
