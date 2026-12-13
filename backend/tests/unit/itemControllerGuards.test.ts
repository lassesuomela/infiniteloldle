import type { items, old_items, users } from "../../generated/prisma";
import * as itemController from "../../controllers/itemController";
import * as oldItemController from "../../controllers/oldItemController";
import * as userV2 from "../../models/v2/user";
import * as itemV2 from "../../models/v2/item";
import * as oldItemV2 from "../../models/v2/oldItem";
import * as gameTracking from "../../models/v2/gameTracking";
import * as itemModel from "../../models/itemModel";
import * as oldItemModel from "../../models/oldItemModel";
import redisCache from "../../cache/cache";

jest.mock("../../models/v2/user");
jest.mock("../../models/v2/item");
jest.mock("../../models/v2/oldItem");
jest.mock("../../models/v2/gameTracking");
jest.mock("../../models/itemModel");
jest.mock("../../models/oldItemModel");
jest.mock("../../cache/cache");
jest.mock("../../middleware/cache");

const mockedUser = jest.mocked(userV2);
const mockedItem = jest.mocked(itemV2);
const mockedOldItem = jest.mocked(oldItemV2);
const mockedTracking = jest.mocked(gameTracking);
const mockedItemModel = jest.mocked(itemModel);
const mockedOldItemModel = jest.mocked(oldItemModel);
const mockedRedis = jest.mocked(redisCache);

interface FakeRequest {
  token: string | undefined;
  user?: users;
  body: unknown;
  headers: Record<string, string>;
  path: string;
}

interface FakeResponse {
  status: jest.Mock;
  json: jest.Mock;
  set: jest.Mock;
}

type Handler = (req: never, res: never) => unknown;

const TOKEN = "token-abcdefghij";

const fakeRequest = (
  token: string | undefined,
  body: unknown,
  authUser?: users,
): FakeRequest => ({
  token,
  user: authUser,
  body,
  headers: {},
  path: "/api/item",
});

const fakeResponse = (): FakeResponse => {
  const res: FakeResponse = {
    status: jest.fn(),
    json: jest.fn(),
    set: jest.fn(),
  };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  return res;
};

const invoke = async (
  handler: Handler,
  req: FakeRequest,
): Promise<FakeResponse> => {
  const res = fakeResponse();
  await handler(req as never, res as never);
  return res;
};

const user = (overrides: Partial<users>): users => ({
  id: 7,
  nickname: "Anonymous",
  token: TOKEN,
  currentChampion: 1,
  timestamp: "1700000000",
  prestige: 0,
  score: 3,
  country: null,
  currentItemId: 3001,
  currentOldItemId: 12,
  currentSplashSkinId: null,
  currentAbilityId: null,
  ...overrides,
});

const INTERNAL_ERROR = { status: "error", message: "Internal server error" };

let errorSpy: jest.SpyInstance;
let logSpy: jest.SpyInstance;

beforeEach(() => {
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
  logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
  mockedRedis.increment.mockResolvedValue(1);
  mockedRedis.getGuessCount.mockResolvedValue(2);
});

afterEach(() => {
  errorSpy.mockRestore();
  logSpy.mockRestore();
  jest.resetAllMocks();
});

describe("itemController", () => {
  const doransBlade: items = { id: 1, itemId: 1055, name: "Doran's Blade" };

  it("GuessItem answers 500 Internal server error when the user has no current item", async () => {
    mockedItem.findByItemId.mockResolvedValue(null);
    mockedItem.findByName.mockResolvedValue(doransBlade);

    const res = await invoke(
      itemController.GuessItem,
      fakeRequest(
        TOKEN,
        { guess: "Doran's Blade" },
        user({ currentItemId: null }),
      ),
    );

    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedItem.findByItemId).not.toHaveBeenCalledWith(null);
    expect(mockedRedis.increment).not.toHaveBeenCalled();
    expect(mockedTracking.recordGuess).not.toHaveBeenCalled();
  });

  it("GuessItem answers 500 Internal server error without a user lookup when req.user is missing", async () => {
    const res = await invoke(
      itemController.GuessItem,
      fakeRequest(TOKEN, { guess: "x" }),
    );

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(mockedItem.findByItemId).not.toHaveBeenCalled();
    expect(mockedItem.findByName).not.toHaveBeenCalled();
    expect(mockedRedis.increment).not.toHaveBeenCalled();
  });

  it("GuessItem answers 500 Internal server error without touching the game state when req.token is missing", async () => {
    const res = await invoke(
      itemController.GuessItem,
      fakeRequest(undefined, { guess: "x" }, user({})),
    );

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(mockedItem.findByItemId).not.toHaveBeenCalled();
    expect(mockedItem.findByName).not.toHaveBeenCalled();
    expect(mockedRedis.increment).not.toHaveBeenCalled();
    expect(mockedTracking.recordGuess).not.toHaveBeenCalled();
  });

  it("GetItemSprite answers Item was not found for that token without a query when req.token is missing", async () => {
    const res = await invoke(
      itemController.GetItemSprite,
      fakeRequest(undefined, undefined),
    );

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Item was not found for that token",
    });
    expect(res.status).not.toHaveBeenCalled();
    expect(mockedItemModel.getItemByToken).not.toHaveBeenCalled();
  });

  it("GuessItem answers 500 and skips the score update and new round when no unsolved item is left", async () => {
    mockedItem.findByItemId.mockResolvedValue(doransBlade);
    mockedItem.findByName.mockResolvedValue(doransBlade);
    mockedItem.findAllItemIds.mockResolvedValue([]);
    mockedUser.getSolvedItemIds.mockResolvedValue([]);

    const res = await invoke(
      itemController.GuessItem,
      fakeRequest(
        TOKEN,
        { guess: doransBlade.name },
        user({ currentItemId: doransBlade.itemId }),
      ),
    );

    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(mockedTracking.recordGuess).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedUser.updateById).not.toHaveBeenCalled();
    expect(mockedTracking.startRound).not.toHaveBeenCalled();
  });
});

describe("oldItemController", () => {
  const sheen: old_items = { id: 12, name: "Sheen", old_item_key: "3057" };

  it("GuessItem answers 500 Internal server error when the user has no current old item", async () => {
    mockedOldItem.findById.mockResolvedValue(null);
    mockedOldItem.findByName.mockResolvedValue(sheen);

    const res = await invoke(
      oldItemController.GuessItem,
      fakeRequest(TOKEN, { guess: "Sheen" }, user({ currentOldItemId: null })),
    );

    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedOldItem.findById).not.toHaveBeenCalledWith(null);
    expect(mockedRedis.increment).not.toHaveBeenCalled();
    expect(mockedTracking.recordGuess).not.toHaveBeenCalled();
  });

  it("GuessItem answers 500 Internal server error without a user lookup when req.user is missing", async () => {
    const res = await invoke(
      oldItemController.GuessItem,
      fakeRequest(TOKEN, { guess: "x" }),
    );

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(mockedOldItem.findById).not.toHaveBeenCalled();
    expect(mockedOldItem.findByName).not.toHaveBeenCalled();
    expect(mockedRedis.increment).not.toHaveBeenCalled();
  });

  it("GuessItem answers 500 Internal server error without touching the game state when req.token is missing", async () => {
    const res = await invoke(
      oldItemController.GuessItem,
      fakeRequest(undefined, { guess: "x" }, user({})),
    );

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(mockedOldItem.findById).not.toHaveBeenCalled();
    expect(mockedOldItem.findByName).not.toHaveBeenCalled();
    expect(mockedRedis.increment).not.toHaveBeenCalled();
    expect(mockedTracking.recordGuess).not.toHaveBeenCalled();
  });

  it("GetItemSprite answers Item was not found for that token without a query when req.token is missing", async () => {
    const res = await invoke(
      oldItemController.GetItemSprite,
      fakeRequest(undefined, undefined),
    );

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Item was not found for that token",
    });
    expect(res.status).not.toHaveBeenCalled();
    expect(mockedOldItemModel.getItemByToken).not.toHaveBeenCalled();
  });

  it("GuessItem answers 500 and skips the score update and new round when no unsolved old item is left", async () => {
    mockedOldItem.findById.mockResolvedValue(sheen);
    mockedOldItem.findByName.mockResolvedValue(sheen);
    mockedOldItem.findAllIds.mockResolvedValue([]);
    mockedUser.getSolvedOldItemIds.mockResolvedValue([]);

    const res = await invoke(
      oldItemController.GuessItem,
      fakeRequest(
        TOKEN,
        { guess: sheen.name },
        user({ currentOldItemId: sheen.id }),
      ),
    );

    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(mockedTracking.recordGuess).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedUser.updateById).not.toHaveBeenCalled();
    expect(mockedTracking.startRound).not.toHaveBeenCalled();
  });
});
