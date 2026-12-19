import crypto from "crypto";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { skins, users } from "../../generated/prisma";
import * as userController from "../../controllers/userController";
import * as userModel from "../../models/userModel";
import * as championModel from "../../models/championModel";
import * as itemModel from "../../models/itemModel";
import * as oldItemModel from "../../models/oldItemModel";
import * as nodeCache from "../../middleware/cache";
import * as userV2 from "../../models/v2/user";
import * as championV2 from "../../models/v2/champion";
import * as itemV2 from "../../models/v2/item";
import * as oldItemV2 from "../../models/v2/oldItem";
import * as skin from "../../models/v2/skin";
import * as ability from "../../models/v2/ability";
import * as gameTracking from "../../models/v2/gameTracking";
import redisCache from "../../cache/cache";
import { logger } from "../../configs/logger";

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
const mockedChampionModel = jest.mocked(championModel);
const mockedItemModel = jest.mocked(itemModel);
const mockedOldItemModel = jest.mocked(oldItemModel);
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
  user?: users;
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
  authUser?: users,
): FakeRequest => ({
  token,
  user: authUser,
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
let loggerErrorSpy: jest.SpyInstance;

beforeEach(() => {
  logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
  loggerErrorSpy = jest
    .spyOn(logger, "error")
    .mockImplementation(() => undefined);
  mockedRedis.delete.mockResolvedValue(undefined as never);
});

afterEach(() => {
  logSpy.mockRestore();
  errorSpy.mockRestore();
  loggerErrorSpy.mockRestore();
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
  it("answers Error on updating user data without a lookup or round change when req.user is missing", async () => {
    const res = await invoke(testCase.handler, fakeRequest(TOKEN, undefined));

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Error on updating user data",
    });
    expect(res.status).not.toHaveBeenCalled();
    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(mockedTracking.markCurrentRoundAsGaveUp).not.toHaveBeenCalled();
    expect(mockedUser.updateById).not.toHaveBeenCalled();
    expect(mockedTracking.startRound).not.toHaveBeenCalled();
  });

  it("moves the user to the one unsolved target, starts its round and clears the guess count", async () => {
    testCase.arrangePool([1, 2], [1]);
    testCase.arrangeSkins([lastSkin]);

    const res = await invoke(
      testCase.handler,
      fakeRequest(TOKEN, undefined, "/api/user", user()),
    );

    expect(mockedUser.findByToken).not.toHaveBeenCalled();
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
    testCase.arrangePool([1, 2], [1, 2]);
    testCase.arrangeSkins([lastSkin]);

    const res = await invoke(
      testCase.handler,
      fakeRequest(TOKEN, undefined, "/api/user", user()),
    );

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

  it("logs the caught error at error when every target is solved", async () => {
    testCase.arrangePool([1, 2], [1, 2]);
    testCase.arrangeSkins([lastSkin]);

    await invoke(
      testCase.handler,

      fakeRequest(TOKEN, undefined, "/api/user", user()),
    );

    expect(loggerErrorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err: expect.any(Error) }),
      expect.any(String),
    );
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("ChangeSplashGuess logging", () => {
  it("logs at error with the champion id when the next champion has no skins", async () => {
    mockedChampion.findAllIds.mockResolvedValue([1, 2]);
    mockedUser.getSolvedSplashChampionIds.mockResolvedValue([1]);
    mockedSkin.findByChampionId.mockResolvedValue([]);

    const res = await invoke(
      userController.ChangeSplashGuess,
      fakeRequest(TOKEN, undefined, "/api/user", user()),
    );

    expect(loggerErrorSpy).toHaveBeenCalledTimes(1);
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ championId: 2 }),
      expect.any(String),
    );
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "No skins found for this champion",
    });
    expect(mockedUser.updateById).not.toHaveBeenCalled();
    expect(mockedTracking.startRound).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();
  });
});

const CHAMPION_ROWS = [row({ id: 1 })];
const ITEM_ROWS = [row({ itemId: 3001 })];
const OLD_ITEM_ROWS = [row({ id: 12 })];
const SPLASH_SKIN: skins = { id: 40, championId: 1, name: "Default", key: "0" };

interface CreatePools {
  champions?: RowDataPacket[];
  items?: RowDataPacket[];
  oldItems?: RowDataPacket[];
  abilityIds?: number[];
}

const arrangeCreate = ({
  champions = CHAMPION_ROWS,
  items = ITEM_ROWS,
  oldItems = OLD_ITEM_ROWS,
  abilityIds = [5],
}: CreatePools): void => {
  mockedChampionModel.getAllIds.mockImplementation((cb) => {
    cb(null, champions, []);
  });
  mockedItemModel.getAllIds.mockImplementation((cb) => {
    cb(null, items, []);
  });
  mockedOldItemModel.getAllIds.mockImplementation((cb) => {
    cb(null, oldItems, []);
  });
  mockedSkin.findByChampionId.mockResolvedValue([SPLASH_SKIN]);
  mockedAbility.findAllIds.mockResolvedValue(abilityIds);
  mockedUser.create.mockResolvedValue(user());
};

// Create answers from nested mysql2 and crypto callbacks, so wait for res.json
// instead of the handler's return value, then leave room for a second answer.
const invokeCreate = async (req: FakeRequest): Promise<FakeResponse> => {
  const res = fakeResponse();
  let timer: NodeJS.Timeout | undefined;
  const answered = new Promise<void>((resolve) => {
    res.json.mockImplementation(() => {
      resolve();
      return res;
    });
    timer = setTimeout(resolve, 2000);
  });
  userController.Create(req as never, res as never);
  await answered;
  clearTimeout(timer);
  await new Promise<void>((resolve) => setTimeout(resolve, 50));
  return res;
};

const createdUser = {
  nickname: "Teemo",
  token: expect.any(String),
  currentChampion: 1,
  timestamp: expect.any(String),
  country: "FI",
  currentItemId: 3001,
  currentOldItemId: 12,
  currentSplashSkinId: SPLASH_SKIN.id,
  currentAbilityId: 5,
};

describe("Create", () => {
  it("creates the user from the fetched rows and answers its token", async () => {
    arrangeCreate({});

    const res = await invokeCreate(
      fakeRequest(undefined, { nickname: "Teemo" }),
    );

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      token: expect.any(String),
    });
    expect(res.status).not.toHaveBeenCalled();
    expect(mockedSkin.findByChampionId).toHaveBeenCalledWith(1);
    expect(mockedUser.create).toHaveBeenCalledTimes(1);
    expect(mockedUser.create).toHaveBeenCalledWith(createdUser);
    const [[body]] = res.json.mock.calls as [[{ token: string }]];
    expect(mockedUser.create.mock.calls[0]?.[0].token).toBe(body.token);
  });

  it("answers 500 Error on creating user without fetching items when the champion list is empty", async () => {
    arrangeCreate({ champions: [] });

    const res = await invokeCreate(
      fakeRequest(undefined, { nickname: "Teemo" }),
    );

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Error on creating user",
    });
    expect(mockedItemModel.getAllIds).not.toHaveBeenCalled();
    expect(mockedUser.create).not.toHaveBeenCalled();
  });

  it("answers 500 Error on fetching item ids without a skin lookup when the item list is empty", async () => {
    arrangeCreate({ items: [] });

    const res = await invokeCreate(
      fakeRequest(undefined, { nickname: "Teemo" }),
    );

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Error on fetching item ids",
    });
    expect(mockedSkin.findByChampionId).not.toHaveBeenCalled();
    expect(mockedUser.create).not.toHaveBeenCalled();
  });

  it("answers 500 Error on creating user without creating one when the old item list is empty", async () => {
    arrangeCreate({ oldItems: [] });

    const res = await invokeCreate(
      fakeRequest(undefined, { nickname: "Teemo" }),
    );

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Error on creating user",
    });
    expect(mockedUser.create).not.toHaveBeenCalled();
  });

  it("still creates the user without a current ability when the ability list is empty", async () => {
    arrangeCreate({ abilityIds: [] });

    const res = await invokeCreate(
      fakeRequest(undefined, { nickname: "Teemo" }),
    );

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      token: expect.any(String),
    });
    expect(res.status).not.toHaveBeenCalled();
    expect(mockedUser.create).toHaveBeenCalledTimes(1);
    expect(mockedUser.create).toHaveBeenCalledWith({
      ...createdUser,
      currentAbilityId: undefined,
    });
    expect(
      mockedUser.create.mock.calls[0]?.[0].currentAbilityId,
    ).toBeUndefined();
  });
});

const NON_STRING_NICKNAMES: { label: string; nickname: unknown }[] = [
  {
    label: "an object",
    nickname: { nickname: "x", score: 999999, prestige: 99 },
  },
  { label: "an array", nickname: ["Teemo"] },
  {
    label: "an array longer than 30",
    nickname: Array.from({ length: 31 }, () => "x"),
  },
  { label: "a number", nickname: 1 },
  { label: "a boolean", nickname: true },
  { label: "null", nickname: null },
];

const nicknameTypeError = {
  status: "error",
  message: "Nickname must be a string",
};

const validationError = {
  status: "error",
  message: expect.any(String),
};

const callCatching = (call: () => unknown): unknown => {
  try {
    call();
    return undefined;
  } catch (error) {
    return error;
  }
};

describe("ChangeNickname nickname type", () => {
  it.each(NON_STRING_NICKNAMES)(
    "answers 400 without a query when the nickname is $label",
    ({ nickname }) => {
      const res = fakeResponse();

      const thrown = callCatching(() =>
        userController.ChangeNickname(
          fakeRequest(TOKEN, { nickname }) as never,
          res as never,
        ),
      );

      expect(thrown).toBeUndefined();
      expect(mockedUserModel.changeNickname).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledTimes(1);
      expect(res.json).toHaveBeenCalledWith(validationError);
    },
  );

  it("answers 400 Nickname must be a string for a null nickname", () => {
    const res = fakeResponse();

    const thrown = callCatching(() =>
      userController.ChangeNickname(
        fakeRequest(TOKEN, { nickname: null }) as never,
        res as never,
      ),
    );

    expect(thrown).toBeUndefined();
    expect(mockedUserModel.changeNickname).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(nicknameTypeError);
  });

  it("truncates a string nickname longer than 30 characters and updates it", () => {
    mockedUserModel.changeNickname.mockImplementation((_data, cb) => {
      cb(null, { affectedRows: 1 } as ResultSetHeader, []);
      return undefined as never;
    });
    const res = fakeResponse();

    userController.ChangeNickname(
      fakeRequest(TOKEN, { nickname: "N".repeat(40) }) as never,
      res as never,
    );

    expect(mockedUserModel.changeNickname).toHaveBeenCalledTimes(1);
    expect(mockedUserModel.changeNickname).toHaveBeenCalledWith(
      { nickname: "N".repeat(30), token: TOKEN },
      expect.any(Function),
    );
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      message: "Nickname updated",
    });
    expect(res.status).not.toHaveBeenCalled();
  });
});

// randomBytes answers synchronously here so that a throw inside its callback
// reaches the test instead of becoming an uncaughtException that kills Jest.
const answerRandomBytesSynchronously = (): jest.SpyInstance =>
  jest.spyOn(crypto, "randomBytes").mockImplementation(((
    size: number,
    cb?: (err: Error | null, buf: Buffer) => void,
  ) => {
    const buf = Buffer.alloc(size, 7);
    if (cb) {
      cb(null, buf);
      return undefined;
    }
    return buf;
  }) as never);

const runCreate = async (
  req: FakeRequest,
): Promise<{ res: FakeResponse; thrown: unknown }> => {
  const res = fakeResponse();
  let timer: NodeJS.Timeout | undefined;
  const answered = new Promise<void>((resolve) => {
    res.json.mockImplementation(() => {
      resolve();
      return res;
    });
    timer = setTimeout(resolve, 2000);
  });
  const thrown = callCatching(() =>
    userController.Create(req as never, res as never),
  );
  if (thrown === undefined) {
    await answered;
  }
  clearTimeout(timer);
  await new Promise<void>((resolve) => setTimeout(resolve, 50));
  return { res, thrown };
};

describe("Create nickname type", () => {
  let randomBytesSpy: jest.SpyInstance;

  beforeEach(() => {
    randomBytesSpy = answerRandomBytesSynchronously();
    arrangeCreate({});
  });

  afterEach(() => {
    randomBytesSpy.mockRestore();
  });

  it.each(NON_STRING_NICKNAMES)(
    "answers 400 without creating a user when the nickname is $label",
    async ({ nickname }) => {
      const { res, thrown } = await runCreate(
        fakeRequest(undefined, { nickname }),
      );

      expect(thrown).toBeUndefined();
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledTimes(1);
      expect(res.json).toHaveBeenCalledWith(validationError);
      expect(mockedUser.create).not.toHaveBeenCalled();
    },
  );

  it("answers 400 Nickname must be a string for a null nickname", async () => {
    const { res, thrown } = await runCreate(
      fakeRequest(undefined, { nickname: null }),
    );

    expect(thrown).toBeUndefined();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(nicknameTypeError);
    expect(mockedUser.create).not.toHaveBeenCalled();
  });

  it.each([
    { label: "has no nickname", body: {} },
    { label: "is missing", body: undefined },
  ])(
    "creates a user with a default Teemo# nickname when the body $label",
    async ({ body }) => {
      const { res, thrown } = await runCreate(fakeRequest(undefined, body));

      expect(thrown).toBeUndefined();
      expect(res.json).toHaveBeenCalledTimes(1);
      expect(res.json).toHaveBeenCalledWith({
        status: "success",
        token: expect.any(String),
      });
      expect(res.status).not.toHaveBeenCalled();
      expect(mockedUser.create).toHaveBeenCalledTimes(1);
      expect(mockedUser.create.mock.calls[0]?.[0].nickname).toMatch(/^Teemo#/);
    },
  );

  it("truncates a string nickname longer than 30 characters", async () => {
    const { res, thrown } = await runCreate(
      fakeRequest(undefined, { nickname: "N".repeat(40) }),
    );

    expect(thrown).toBeUndefined();
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      token: expect.any(String),
    });
    expect(mockedUser.create).toHaveBeenCalledTimes(1);
    expect(mockedUser.create.mock.calls[0]?.[0].nickname).toBe("N".repeat(30));
  });
});
