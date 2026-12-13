import type { QueryError } from "mysql2";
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
import { logger } from "../../configs/logger";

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
let debugSpy: jest.SpyInstance;
let loggerErrorSpy: jest.SpyInstance;

beforeEach(() => {
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
  logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
  debugSpy = jest.spyOn(logger, "debug").mockImplementation(() => undefined);
  loggerErrorSpy = jest
    .spyOn(logger, "error")
    .mockImplementation(() => undefined);
  mockedRedis.increment.mockResolvedValue(1);
  mockedRedis.getGuessCount.mockResolvedValue(2);
});

afterEach(() => {
  errorSpy.mockRestore();
  logSpy.mockRestore();
  debugSpy.mockRestore();
  loggerErrorSpy.mockRestore();
  jest.resetAllMocks();
});

const tokenQueryError = (): QueryError =>
  Object.assign(new Error("Lock wait timeout exceeded"), {
    code: "ER_LOCK_WAIT_TIMEOUT",
    fatal: false,
    sql: `SELECT itemId FROM items WHERE users.token = '${TOKEN}'`,
  }) as QueryError;

const expectDebugAfterRecordGuess = (): void => {
  expect(mockedTracking.recordGuess).toHaveBeenCalledTimes(1);
  expect(debugSpy).toHaveBeenCalledTimes(1);
  const [recordedAt] = mockedTracking.recordGuess.mock.invocationCallOrder;
  const [loggedAt] = debugSpy.mock.invocationCallOrder;
  expect(loggedAt).toBeGreaterThan(recordedAt ?? Number.POSITIVE_INFINITY);
};

const expectRecordGuessFailureLogged = (
  res: FakeResponse,
  err: Error,
): void => {
  expect(debugSpy).not.toHaveBeenCalled();
  expect(loggerErrorSpy).toHaveBeenCalledTimes(1);
  expect(loggerErrorSpy).toHaveBeenCalledWith(
    expect.objectContaining({ err }),
    expect.any(String),
  );
  expect(res.status).toHaveBeenCalledWith(500);
  expect(res.json).toHaveBeenCalledTimes(1);
  expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
};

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

  it("GuessItem logs the evaluated guess at debug", async () => {
    const longSword: items = { id: 2, itemId: 1036, name: "Long Sword" };
    mockedUser.findByToken.mockResolvedValue(
      user({ currentItemId: doransBlade.itemId }),
    );
    mockedItem.findByItemId.mockResolvedValue(doransBlade);
    mockedItem.findByName.mockResolvedValue(longSword);

    const res = await invoke(
      itemController.GuessItem,
      fakeRequest(TOKEN, { guess: longSword.name }),
    );

    expect(debugSpy).toHaveBeenCalledTimes(1);
    expect(debugSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        game: "item",
        userId: 7,
        guess: "Long Sword",
        guessId: 1036,
        target: "Doran's Blade",
        targetId: 1055,
        correct: false,
      }),
      "Guess evaluated",
    );
    expect(JSON.stringify(debugSpy.mock.calls)).not.toContain(TOKEN);
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      correctGuess: false,
      itemId: 1036,
      name: "Long Sword",
      guessCount: 2,
    });
  });

  it("GuessItem does not log a guess when the item is unknown", async () => {
    mockedUser.findByToken.mockResolvedValue(
      user({ currentItemId: doransBlade.itemId }),
    );
    mockedItem.findByItemId.mockResolvedValue(doransBlade);
    mockedItem.findByName.mockResolvedValue(null);

    const res = await invoke(
      itemController.GuessItem,
      fakeRequest(TOKEN, { guess: "Nothing" }),
    );

    expect(debugSpy).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "No item with that name",
    });
  });

  it("GuessItem logs the caught error at error when the user has no current item", async () => {
    mockedUser.findByToken.mockResolvedValue(user({ currentItemId: null }));
    mockedItem.findByName.mockResolvedValue(doransBlade);

    const res = await invoke(
      itemController.GuessItem,
      fakeRequest(TOKEN, { guess: "Doran's Blade" }),
    );

    expect(loggerErrorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err: expect.any(Error) }),
      expect.any(String),
    );
    expect(debugSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
  });

  it("GuessItem does not log a guess when recordGuess rejects", async () => {
    const err = new Error("db");
    const longSword: items = { id: 2, itemId: 1036, name: "Long Sword" };
    mockedUser.findByToken.mockResolvedValue(
      user({ currentItemId: doransBlade.itemId }),
    );
    mockedItem.findByItemId.mockResolvedValue(doransBlade);
    mockedItem.findByName.mockResolvedValue(longSword);
    mockedTracking.recordGuess.mockRejectedValue(err);

    const res = await invoke(
      itemController.GuessItem,
      fakeRequest(TOKEN, { guess: longSword.name }),
    );

    expectRecordGuessFailureLogged(res, err);
  });

  it("GuessItem logs the evaluated guess after recordGuess", async () => {
    const longSword: items = { id: 2, itemId: 1036, name: "Long Sword" };
    mockedUser.findByToken.mockResolvedValue(
      user({ currentItemId: doransBlade.itemId }),
    );
    mockedItem.findByItemId.mockResolvedValue(doransBlade);
    mockedItem.findByName.mockResolvedValue(longSword);

    const res = await invoke(
      itemController.GuessItem,
      fakeRequest(TOKEN, { guess: longSword.name }),
    );

    expectDebugAfterRecordGuess();
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "success", correctGuess: false }),
    );
  });

  it("GetItemSprite logs a query failure at error with the caught err", async () => {
    const err = tokenQueryError();
    mockedItemModel.getItemByToken.mockImplementation((_token, cb) => {
      cb(err, [], []);
    });

    const res = await invoke(
      itemController.GetItemSprite,
      fakeRequest(TOKEN, undefined),
    );

    expect(loggerErrorSpy).toHaveBeenCalledTimes(1);
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err }),
      expect.any(String),
    );
    expect(logSpy).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Error on fetching item",
    });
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

  it("GuessItem logs the evaluated guess at debug", async () => {
    mockedUser.findByToken.mockResolvedValue(
      user({ currentOldItemId: sheen.id }),
    );
    mockedOldItem.findById.mockResolvedValue(sheen);
    mockedOldItem.findByName.mockResolvedValue(sheen);
    mockedOldItem.findAllIds.mockResolvedValue([12, 13]);
    mockedUser.getSolvedOldItemIds.mockResolvedValue([]);

    const res = await invoke(
      oldItemController.GuessItem,
      fakeRequest(TOKEN, { guess: sheen.name }),
    );

    expect(debugSpy).toHaveBeenCalledTimes(1);
    expect(debugSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        game: "oldItem",
        userId: 7,
        guess: "Sheen",
        guessId: 12,
        target: "Sheen",
        targetId: 12,
        correct: true,
      }),
      "Guess evaluated",
    );
    expect(JSON.stringify(debugSpy.mock.calls)).not.toContain(TOKEN);
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      correctGuess: true,
      itemId: "3057",
      name: "Sheen",
      guessCount: 2,
    });
  });

  it("GuessItem logs the caught error at error when the user has no current old item", async () => {
    mockedUser.findByToken.mockResolvedValue(user({ currentOldItemId: null }));
    mockedOldItem.findByName.mockResolvedValue(sheen);

    const res = await invoke(
      oldItemController.GuessItem,
      fakeRequest(TOKEN, { guess: "Sheen" }),
    );

    expect(loggerErrorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err: expect.any(Error) }),
      expect.any(String),
    );
    expect(debugSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
  });

  it("GuessItem does not log a guess when recordGuess rejects", async () => {
    const err = new Error("db");
    const triforce: old_items = {
      id: 13,
      name: "Trinity Force",
      old_item_key: "3078",
    };
    mockedUser.findByToken.mockResolvedValue(
      user({ currentOldItemId: sheen.id }),
    );
    mockedOldItem.findById.mockResolvedValue(sheen);
    mockedOldItem.findByName.mockResolvedValue(triforce);
    mockedTracking.recordGuess.mockRejectedValue(err);

    const res = await invoke(
      oldItemController.GuessItem,
      fakeRequest(TOKEN, { guess: triforce.name }),
    );

    expectRecordGuessFailureLogged(res, err);
  });

  it("GuessItem logs the evaluated guess after recordGuess", async () => {
    const triforce: old_items = {
      id: 13,
      name: "Trinity Force",
      old_item_key: "3078",
    };
    mockedUser.findByToken.mockResolvedValue(
      user({ currentOldItemId: sheen.id }),
    );
    mockedOldItem.findById.mockResolvedValue(sheen);
    mockedOldItem.findByName.mockResolvedValue(triforce);

    const res = await invoke(
      oldItemController.GuessItem,
      fakeRequest(TOKEN, { guess: triforce.name }),
    );

    expectDebugAfterRecordGuess();
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "success", correctGuess: false }),
    );
  });

  it("GetItemSprite logs a query failure at error with the caught err", async () => {
    const err = tokenQueryError();
    mockedOldItemModel.getItemByToken.mockImplementation((_token, cb) => {
      cb(err, [], []);
    });

    const res = await invoke(
      oldItemController.GetItemSprite,
      fakeRequest(TOKEN, undefined),
    );

    expect(loggerErrorSpy).toHaveBeenCalledTimes(1);
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err }),
      expect.any(String),
    );
    expect(logSpy).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Error on fetching item",
    });
  });
});
