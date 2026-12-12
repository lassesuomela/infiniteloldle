import type { RowDataPacket } from "mysql2";
import type { skins, users } from "../../generated/prisma";
import * as userController from "../../controllers/userController";
import * as userModel from "../../models/userModel";
import * as nodeCache from "../../middleware/cache";
import * as userV2 from "../../models/v2/user";
import * as championV2 from "../../models/v2/champion";
import * as itemV2 from "../../models/v2/item";
import * as oldItemV2 from "../../models/v2/oldItem";
import * as skin from "../../models/v2/skin";
import * as ability from "../../models/v2/ability";
import * as gameTracking from "../../models/v2/gameTracking";
import redisCache from "../../cache/cache";

jest.mock("../../models/userModel");
jest.mock("../../models/championModel");
jest.mock("../../models/itemModel");
jest.mock("../../models/oldItemModel");
jest.mock("../../middleware/cache");
jest.mock("../../models/v2/user");
jest.mock("../../models/v2/champion");
jest.mock("../../models/v2/item");
jest.mock("../../models/v2/oldItem");
jest.mock("../../models/v2/skin");
jest.mock("../../models/v2/ability");
jest.mock("../../models/v2/gameTracking");
jest.mock("../../cache/cache");

const mockedUserModel = jest.mocked(userModel);
const mockedNodeCache = jest.mocked(nodeCache);
const mockedUser = jest.mocked(userV2);
const mockedChampion = jest.mocked(championV2);
const mockedItem = jest.mocked(itemV2);
const mockedOldItem = jest.mocked(oldItemV2);
const mockedSkin = jest.mocked(skin);
const mockedAbility = jest.mocked(ability);
const mockedTracking = jest.mocked(gameTracking);
const mockedRedis = jest.mocked(redisCache);

interface FakeRequest {
  token: string | undefined;
  body: unknown;
  headers: Record<string, string>;
  path: string;
  get: jest.Mock;
}

interface FakeResponse {
  status: jest.Mock;
  json: jest.Mock;
  set: jest.Mock;
}

type Handler = (req: never, res: never) => unknown;

const TOKEN = "token-abcdefghij";
const USER_ID = 7;

const fakeRequest = (
  token: string | undefined,
  body: unknown,
  path = "/api/user",
): FakeRequest => ({
  token,
  body,
  headers: {},
  path,
  get: jest.fn().mockReturnValue("FI"),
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

const user = (overrides: Partial<users> = {}): users => ({
  id: USER_ID,
  nickname: "Anonymous",
  token: TOKEN,
  currentChampion: 1,
  timestamp: "1700000000",
  prestige: 0,
  score: 3,
  country: null,
  currentItemId: 3001,
  currentOldItemId: 12,
  currentSplashSkinId: 40,
  currentAbilityId: 5,
  ...overrides,
});

const answerUserData = (rows: RowDataPacket[][]): void => {
  mockedUserModel.fetchByTokenForUserDataAPI.mockImplementation(
    (_token, cb) => {
      cb(null, rows, []);
      return undefined as never;
    },
  );
};

const row = (values: Record<string, unknown>): RowDataPacket =>
  values as RowDataPacket;

let logSpy: jest.SpyInstance;
let errorSpy: jest.SpyInstance;

beforeEach(() => {
  logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
  mockedRedis.delete.mockResolvedValue(undefined as never);
});

afterEach(() => {
  logSpy.mockRestore();
  errorSpy.mockRestore();
  jest.resetAllMocks();
});

describe("CheckToken", () => {
  it("answers Token is not valid without a cache or model lookup when req.token is missing", async () => {
    const res = await invoke(
      userController.CheckToken,
      fakeRequest(undefined, undefined),
    );

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Token is not valid",
    });
    expect(res.status).not.toHaveBeenCalled();
    expect(mockedNodeCache.checkCache).not.toHaveBeenCalled();
    expect(mockedUserModel.fetchByTokenForUserDataAPI).not.toHaveBeenCalled();
  });

  it("answers the cached body with X-CACHE HIT when the key is cached", async () => {
    const cached = { status: "success", message: "Token is valid", player: {} };
    const ttl = Date.UTC(2026, 0, 1);
    mockedNodeCache.checkCache.mockReturnValue(true);
    mockedNodeCache.getCache.mockReturnValue(cached);
    mockedNodeCache.getTtl.mockReturnValue(ttl);

    const res = await invoke(
      userController.CheckToken,
      fakeRequest(TOKEN, undefined),
    );

    expect(mockedNodeCache.checkCache).toHaveBeenCalledWith(
      `/api/user:${TOKEN}`,
    );
    expect(res.set).toHaveBeenCalledWith("X-CACHE", "HIT");
    expect(res.set).toHaveBeenCalledWith(
      "X-CACHE-REMAINING",
      "2026-01-01T00:00:00.000Z",
    );
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(cached);
    expect(mockedUserModel.fetchByTokenForUserDataAPI).not.toHaveBeenCalled();
  });

  it("answers the player with its rank and caches the body for 30 seconds on a miss", async () => {
    mockedNodeCache.checkCache.mockReturnValue(false);
    answerUserData([
      [row({ nickname: "Teemo", score: 12 })],
      [row({ user_rank: 4 })],
    ]);
    const expected = {
      status: "success",
      message: "Token is valid",
      player: { nickname: "Teemo", score: 12, user_rank: 4 },
    };

    const res = await invoke(
      userController.CheckToken,
      fakeRequest(TOKEN, undefined),
    );

    expect(mockedUserModel.fetchByTokenForUserDataAPI).toHaveBeenCalledWith(
      TOKEN,
      expect.any(Function),
    );
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(expected);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.set).toHaveBeenCalledWith("X-CACHE", "MISS");
    expect(mockedNodeCache.saveCache).toHaveBeenCalledWith(
      `/api/user:${TOKEN}`,
      expected,
    );
    expect(mockedNodeCache.changeTTL).toHaveBeenCalledWith(
      `/api/user:${TOKEN}`,
      30,
    );
  });

  it("answers user_rank n/a when the user has no rank row", async () => {
    mockedNodeCache.checkCache.mockReturnValue(false);
    answerUserData([[row({ nickname: "Teemo", score: 0 })], []]);

    const res = await invoke(
      userController.CheckToken,
      fakeRequest(TOKEN, undefined),
    );

    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      message: "Token is valid",
      player: { nickname: "Teemo", score: 0, user_rank: "n/a" },
    });
  });

  it("answers 500 Error on fetching user when no row matches the token", async () => {
    mockedNodeCache.checkCache.mockReturnValue(false);
    answerUserData([[], []]);

    const res = await invoke(
      userController.CheckToken,
      fakeRequest(TOKEN, undefined),
    );

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Error on fetching user",
    });
    expect(mockedNodeCache.saveCache).not.toHaveBeenCalled();
  });
});

const NO_USER = {
  status: "error",
  message: "No user was found with that token",
};

describe("ChangeCountry, ChangeNickname and DeleteUser", () => {
  it("ChangeCountry answers No user was found with that token without a query when req.token is missing", async () => {
    const res = await invoke(
      userController.ChangeCountry,
      fakeRequest(undefined, undefined),
    );

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(NO_USER);
    expect(res.status).not.toHaveBeenCalled();
    expect(mockedUserModel.setCountry).not.toHaveBeenCalled();
  });

  it("ChangeNickname answers No user was found with that token without a query when req.token is missing", async () => {
    const res = await invoke(
      userController.ChangeNickname,
      fakeRequest(undefined, { nickname: "Teemo" }),
    );

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(NO_USER);
    expect(res.status).not.toHaveBeenCalled();
    expect(mockedUserModel.changeNickname).not.toHaveBeenCalled();
  });

  it("ChangeNickname still answers Nickname is required first when both nickname and req.token are missing", async () => {
    const res = await invoke(
      userController.ChangeNickname,
      fakeRequest(undefined, undefined),
    );

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Nickname is required",
    });
    expect(mockedUserModel.changeNickname).not.toHaveBeenCalled();
  });

  it("DeleteUser answers No user was found with that token without a query when req.token is missing", async () => {
    const res = await invoke(
      userController.DeleteUser,
      fakeRequest(undefined, undefined),
    );

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(NO_USER);
    expect(res.status).not.toHaveBeenCalled();
    expect(mockedUserModel.deleteUser).not.toHaveBeenCalled();
  });
});

interface GuessChangeCase {
  name: string;
  handler: Handler;
  gameType: string;
  successMessage: string;
  arrangePool: (all: number[], solved: number[]) => void;
  arrangeSkins: (found: skins[]) => void;
  userUpdate: Partial<users>;
  roundTarget: { targetId: number; targetVariantId?: number };
  redisKey: string;
}

const lastSkin: skins = { id: 55, championId: 2, name: "Pool Party", key: "4" };

const guessChangeCases: GuessChangeCase[] = [
  {
    name: "ChangeChampionGuess",
    handler: userController.ChangeChampionGuess,
    gameType: "champion",
    successMessage: "Changed guess to champion game",
    arrangePool: (all, solved) => {
      mockedChampion.findAllIds.mockResolvedValue(all);
      mockedUser.getSolvedChampionIds.mockResolvedValue(solved);
    },
    arrangeSkins: () => undefined,
    userUpdate: { currentChampion: 2 },
    roundTarget: { targetId: 2 },
    redisKey: `userId:${USER_ID}:champion:guessCount`,
  },
  {
    name: "ChangeSplashGuess",
    handler: userController.ChangeSplashGuess,
    gameType: "splash",
    successMessage: "Changed splash guess",
    arrangePool: (all, solved) => {
      mockedChampion.findAllIds.mockResolvedValue(all);
      mockedUser.getSolvedSplashChampionIds.mockResolvedValue(solved);
    },
    arrangeSkins: (found) => {
      mockedSkin.findByChampionId.mockResolvedValue(found);
    },
    userUpdate: { currentSplashSkinId: lastSkin.id },
    roundTarget: { targetId: 2, targetVariantId: lastSkin.id },
    redisKey: `userId:${USER_ID}:splash:guessCount`,
  },
  {
    name: "ChangeItemGuess",
    handler: userController.ChangeItemGuess,
    gameType: "item",
    successMessage: "Changed item guess",
    arrangePool: (all, solved) => {
      mockedItem.findAllItemIds.mockResolvedValue(all);
      mockedUser.getSolvedItemIds.mockResolvedValue(solved);
    },
    arrangeSkins: () => undefined,
    userUpdate: { currentItemId: 2 },
    roundTarget: { targetId: 2 },
    redisKey: `userId:${USER_ID}:item:guessCount`,
  },
  {
    name: "ChangeOldItemGuess",
    handler: userController.ChangeOldItemGuess,
    gameType: "oldItem",
    successMessage: "Changed old item guess",
    arrangePool: (all, solved) => {
      mockedOldItem.findAllIds.mockResolvedValue(all);
      mockedUser.getSolvedOldItemIds.mockResolvedValue(solved);
    },
    arrangeSkins: () => undefined,
    userUpdate: { currentOldItemId: 2 },
    roundTarget: { targetId: 2 },
    redisKey: `userId:${USER_ID}:oldItem:guessCount`,
  },
  {
    name: "ChangeAbilityGuess",
    handler: userController.ChangeAbilityGuess,
    gameType: "ability",
    successMessage: "Changed ability guess",
    arrangePool: (all, solved) => {
      mockedAbility.findAllIds.mockResolvedValue(all);
      mockedUser.getSolvedAbilityIds.mockResolvedValue(solved);
    },
    arrangeSkins: () => undefined,
    userUpdate: { currentAbilityId: 2 },
    roundTarget: { targetId: 2 },
    redisKey: `userId:${USER_ID}:ability:guessCount`,
  },
];

describe.each(guessChangeCases)("$name", (testCase) => {
  it("answers Token is invalid without a user lookup when req.token is missing", async () => {
    const res = await invoke(testCase.handler, fakeRequest(undefined, undefined));

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Token is invalid",
    });
    expect(res.status).not.toHaveBeenCalled();
    expect(mockedUser.findByToken).not.toHaveBeenCalled();
  });

  it("moves the user to the one unsolved target, starts its round and clears the guess count", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    testCase.arrangePool([1, 2], [1]);
    testCase.arrangeSkins([lastSkin]);

    const res = await invoke(testCase.handler, fakeRequest(TOKEN, undefined));

    expect(mockedUser.findByToken).toHaveBeenCalledWith(TOKEN);
    expect(mockedTracking.markCurrentRoundAsGaveUp).toHaveBeenCalledWith({
      userId: USER_ID,
      gameType: testCase.gameType,
    });
    expect(mockedUser.updateById).toHaveBeenCalledWith(
      USER_ID,
      testCase.userUpdate,
    );
    expect(mockedTracking.startRound).toHaveBeenCalledWith({
      userId: USER_ID,
      gameType: testCase.gameType,
      ...testCase.roundTarget,
    });
    expect(mockedRedis.delete).toHaveBeenCalledWith(testCase.redisKey);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      message: testCase.successMessage,
    });
    expect(res.status).not.toHaveBeenCalled();
  });

  it("answers Error on updating user data and changes no round when every target is solved", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    testCase.arrangePool([1, 2], [1, 2]);
    testCase.arrangeSkins([lastSkin]);

    const res = await invoke(testCase.handler, fakeRequest(TOKEN, undefined));

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Error on updating user data",
    });
    expect(res.status).not.toHaveBeenCalled();
    expect(mockedSkin.findByChampionId).not.toHaveBeenCalledWith(undefined);
    expect(mockedUser.updateById).not.toHaveBeenCalled();
    expect(mockedTracking.startRound).not.toHaveBeenCalled();
    expect(mockedRedis.delete).not.toHaveBeenCalled();
  });
});
