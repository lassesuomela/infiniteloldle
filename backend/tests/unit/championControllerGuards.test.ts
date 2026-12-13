import { promises as fsp } from "fs";
import path from "path";
import type { QueryError, RowDataPacket } from "mysql2";
import type {
  abilities,
  champions,
  skins,
  users,
} from "../../generated/prisma";
import * as championController from "../../controllers/championController";
import * as championModel from "../../models/championModel";
import * as userV2 from "../../models/v2/user";
import * as championV2 from "../../models/v2/champion";
import * as ability from "../../models/v2/ability";
import * as skin from "../../models/v2/skin";
import * as gameTracking from "../../models/v2/gameTracking";
import * as nodeCache from "../../middleware/cache";
import redisCache from "../../cache/cache";
import { logger } from "../../configs/logger";

jest.mock("../../models/championModel");
jest.mock("../../models/v2/user");
jest.mock("../../models/v2/champion");
jest.mock("../../models/v2/ability");
jest.mock("../../models/v2/skin");
jest.mock("../../models/v2/gameTracking");
jest.mock("../../middleware/cache");
jest.mock("../../cache/cache");

const mockedChampionModel = jest.mocked(championModel);
const mockedUser = jest.mocked(userV2);
const mockedChampion = jest.mocked(championV2);
const mockedAbility = jest.mocked(ability);
const mockedSkin = jest.mocked(skin);
const mockedTracking = jest.mocked(gameTracking);
const mockedNodeCache = jest.mocked(nodeCache);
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

type SkinWithChampion = skins & { champion: champions };
type AbilityWithChampion = abilities & { champion: champions };

const TOKEN = "token-abcdefghij";
const USER_ID = 7;
const INTERNAL_ERROR = { status: "error", message: "Internal server error" };
const TTL = Date.UTC(2026, 0, 1);
const TTL_ISO = "2026-01-01T00:00:00.000Z";

const fakeRequest = (
  token: string | undefined,
  body: unknown,
  path = "/api/champion",
): FakeRequest => ({
  token,
  body,
  headers: {},
  path,
});

const authedRequest = (body: unknown, reqUser: users): FakeRequest => ({
  ...fakeRequest(TOKEN, body),
  user: reqUser,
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

const ahri: champions = {
  id: 1,
  name: "Ahri",
  championKey: "Ahri",
  title: "the Nine-Tailed Fox",
  resource: "Mana",
  skinCount: 10,
  position: "Middle",
  gender: 2,
  rangeType: "Ranged",
  region: "Ionia",
  released: "2011",
  genre: "Mage,Assassin",
  damageType: "Magic",
};

const lux: champions = {
  id: 3,
  name: "Lux",
  championKey: "Lux",
  title: "the Lady of Luminosity",
  resource: "Mana",
  skinCount: 12,
  position: "Middle,Support",
  gender: 2,
  rangeType: "Ranged",
  region: "Demacia",
  released: "2010",
  genre: "Mage,Support",
  damageType: "Magic",
};

const ahriSkin: SkinWithChampion = {
  id: 40,
  championId: 1,
  name: "Arcade Ahri",
  key: "27",
  champion: ahri,
};

const garenSkin: skins = {
  id: 41,
  championId: 2,
  name: "Commando Garen",
  key: "2",
};

const ahriQ: AbilityWithChampion = {
  id: 5,
  championId: 1,
  name: "Orb of Deception",
  key: "Q",
  champion: ahri,
};

type ComparedField =
  | "position"
  | "rangeType"
  | "region"
  | "genre"
  | "damageType";

const comparedFields: ComparedField[] = [
  "position",
  "rangeType",
  "region",
  "genre",
  "damageType",
];

const prismaNullIdError = (): Error =>
  new Error("Argument `id` must not be null.");

const row = (values: Record<string, unknown>): RowDataPacket =>
  values as RowDataPacket;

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
  mockedRedis.delete.mockResolvedValue(undefined as never);
});

afterEach(() => {
  errorSpy.mockRestore();
  logSpy.mockRestore();
  debugSpy.mockRestore();
  loggerErrorSpy.mockRestore();
  jest.resetAllMocks();
});

const expectLoggedError = (): void => {
  expect(loggerErrorSpy).toHaveBeenCalledWith(
    expect.objectContaining({ err: expect.any(Error) }),
    expect.any(String),
  );
};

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

const guessHandlers: [string, Handler][] = [
  ["Guess", championController.Guess],
  ["GuessSplash", championController.GuessSplash],
  ["GuessAbility", championController.GuessAbility],
];

const spriteHandlers: [string, Handler][] = [
  ["GetSplashArt", championController.GetSplashArt],
  ["GetAbilitySprite", championController.GetAbilitySprite],
];

describe.each(guessHandlers)("%s req.user guard", (_name, handler) => {
  it("answers 500 Internal server error without a user lookup when req.user is missing", async () => {
    const res = await invoke(handler, fakeRequest(TOKEN, { guess: "Ahri" }));

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(mockedChampion.findById).not.toHaveBeenCalled();
    expect(mockedChampion.findByName).not.toHaveBeenCalled();
    expect(mockedSkin.findById).not.toHaveBeenCalled();
    expect(mockedAbility.findById).not.toHaveBeenCalled();
    expect(mockedRedis.increment).not.toHaveBeenCalled();
  });

  it("still answers Guess is required first when both guess and req.user are missing", async () => {
    const res = await invoke(handler, fakeRequest(TOKEN, undefined));

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Guess is required",
    });
    expect(mockedUser.findByToken).not.toHaveBeenCalled();
  });

  it("answers 500 Internal server error without touching the game state when req.token is missing", async () => {
    const res = await invoke(
      handler,
      { ...authedRequest({ guess: "Ahri" }, user()), token: undefined },
    );

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(mockedChampion.findById).not.toHaveBeenCalled();
    expect(mockedChampion.findByName).not.toHaveBeenCalled();
    expect(mockedSkin.findById).not.toHaveBeenCalled();
    expect(mockedAbility.findById).not.toHaveBeenCalled();
    expect(mockedRedis.increment).not.toHaveBeenCalled();
    expect(mockedTracking.recordGuess).not.toHaveBeenCalled();
  });
});

describe.each(spriteHandlers)("%s req.user guard", (_name, handler) => {
  it("answers 500 Internal server error without a user lookup or cache read when req.user is missing", async () => {
    const res = await invoke(handler, fakeRequest(TOKEN, undefined));

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(mockedNodeCache.checkCache).not.toHaveBeenCalled();
    expect(mockedSkin.findById).not.toHaveBeenCalled();
    expect(mockedAbility.findById).not.toHaveBeenCalled();
    expect(mockedUser.updateById).not.toHaveBeenCalled();
  });
});

describe("GetAllChampions", () => {
  it("answers the cached champion list with X-CACHE HIT without a token", () => {
    const cached = {
      status: "success",
      champions: [{ value: "Ahri", image: "Ahri" }],
    };
    mockedNodeCache.checkCache.mockReturnValue(true);
    mockedNodeCache.getCache.mockReturnValue(cached);
    const res = fakeResponse();

    championController.GetAllChampions(
      fakeRequest(undefined, undefined, "/champions") as never,
      res as never,
    );

    expect(mockedNodeCache.checkCache).toHaveBeenCalledWith("/champions");
    expect(res.set).toHaveBeenCalledWith("X-CACHE", "HIT");
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(cached);
    expect(mockedChampionModel.getAllNamesAndKeys).not.toHaveBeenCalled();
    expect(mockedUser.findByToken).not.toHaveBeenCalled();
  });

  it("answers and caches the champion names and keys for a day on a miss", () => {
    mockedNodeCache.checkCache.mockReturnValue(false);
    mockedChampionModel.getAllNamesAndKeys.mockImplementation((cb) => {
      cb(
        null,
        [
          row({ name: "Ahri", championKey: "Ahri" }),
          row({ name: "Lux", championKey: "Lux" }),
        ],
        [],
      );
    });
    const expected = {
      status: "success",
      champions: [
        { value: "Ahri", image: "Ahri" },
        { value: "Lux", image: "Lux" },
      ],
    };
    const res = fakeResponse();

    championController.GetAllChampions(
      fakeRequest(undefined, undefined, "/champions") as never,
      res as never,
    );

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(expected);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.set).toHaveBeenCalledWith("X-CACHE", "MISS");
    expect(mockedNodeCache.saveCache).toHaveBeenCalledWith(
      "/champions",
      expected,
    );
    expect(mockedNodeCache.changeTTL).toHaveBeenCalledWith(
      "/champions",
      86400,
    );
  });

  it("answers status error with the query error and caches nothing when the query fails", () => {
    const failure = Object.assign(new Error("connect ECONNREFUSED"), {
      code: "ECONNREFUSED",
    }) as QueryError;
    mockedNodeCache.checkCache.mockReturnValue(false);
    mockedChampionModel.getAllNamesAndKeys.mockImplementation((cb) => {
      cb(failure, [], []);
    });
    const res = fakeResponse();

    championController.GetAllChampions(
      fakeRequest(undefined, undefined, "/champions") as never,
      res as never,
    );

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({ status: "error", error: failure });
    expect(mockedNodeCache.saveCache).not.toHaveBeenCalled();
  });
});

describe("Guess", () => {
  it("answers the guessed champion's properties and similarities on a wrong guess", async () => {
    mockedChampion.findById.mockResolvedValue(ahri);
    mockedChampion.findByName.mockResolvedValue(lux);
    mockedRedis.getGuessCount.mockResolvedValue(2);

    const res = await invoke(
      championController.Guess,
      authedRequest({ guess: "Lux" }, user()),
    );

    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(mockedChampion.findById).toHaveBeenCalledWith(1);
    expect(mockedRedis.increment).toHaveBeenCalledWith(
      "userId:7:champion:guessCount",
    );
    expect(mockedTracking.recordGuess).toHaveBeenCalledWith({
      userId: USER_ID,
      gameType: "champion",
      targetId: 1,
      guessId: 3,
      isCorrect: false,
    });
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      correctGuess: false,
      properties: [
        {
          guessedChampion: "Lux",
          championKey: "Lux",
          resource: "Mana",
          gender: 2,
          position: "Middle,Support",
          rangeType: "Ranged",
          region: "Demacia",
          releaseYear: "2010",
          genre: "Mage,Support",
          damageType: "Magic",
        },
        {
          sameResource: true,
          sameGender: true,
          sameReleaseYear: ">",
          samePosition: "partial",
          sameRangeType: true,
          sameRegion: false,
          sameGenre: "partial",
          sameDamageType: true,
        },
      ],
      guessCount: 2,
    });
    expect(mockedUser.updateById).not.toHaveBeenCalled();
  });

  it("moves the user to the one unsolved champion and answers the title on a correct guess", async () => {
    mockedChampion.findById.mockResolvedValue(ahri);
    mockedChampion.findByName.mockResolvedValue(ahri);
    mockedRedis.getGuessCount.mockResolvedValue(4);
    mockedChampion.findAllIds.mockResolvedValue([1, 2]);
    mockedUser.getSolvedChampionIds.mockResolvedValue([]);

    const res = await invoke(
      championController.Guess,
      authedRequest({ guess: "Ahri" }, user({ token: TOKEN.toUpperCase() })),
    );

    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(mockedUser.addSolvedChampion).toHaveBeenCalledWith(USER_ID, 1, 4);
    expect(mockedRedis.delete).toHaveBeenCalledWith(
      "userId:7:champion:guessCount",
    );
    expect(mockedUser.clearSolvedChampions).not.toHaveBeenCalled();
    expect(mockedUser.updateById).toHaveBeenCalledWith(USER_ID, {
      currentChampion: 2,
      prestige: 0,
      score: { increment: 1 },
    });
    expect(mockedTracking.startRound).toHaveBeenCalledWith({
      userId: USER_ID,
      gameType: "champion",
      targetId: 2,
    });
    expect(mockedNodeCache.deleteCache).toHaveBeenCalledWith(`/user:${TOKEN}`);
    expect(mockedNodeCache.deleteCache).not.toHaveBeenCalledWith(
      `/user:${TOKEN.toUpperCase()}`,
    );
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      correctGuess: true,
      properties: [
        {
          guessedChampion: "Ahri",
          championKey: "Ahri",
          resource: "Mana",
          gender: 2,
          position: "Middle",
          rangeType: "Ranged",
          region: "Ionia",
          releaseYear: "2011",
          genre: "Mage,Assassin",
          damageType: "Magic",
        },
        {
          sameResource: true,
          sameGender: true,
          sameReleaseYear: "=",
          samePosition: true,
          sameRangeType: true,
          sameRegion: true,
          sameGenre: true,
          sameDamageType: true,
        },
      ],
      title: "the Nine-Tailed Fox",
      guessCount: 4,
    });
  });

  it("answers 500 Internal server error and changes no user when the champion pool is empty", async () => {
    mockedChampion.findById.mockResolvedValue(ahri);
    mockedChampion.findByName.mockResolvedValue(ahri);
    mockedRedis.getGuessCount.mockResolvedValue(4);
    mockedChampion.findAllIds.mockResolvedValue([]);
    mockedUser.getSolvedChampionIds.mockResolvedValue([]);

    const res = await invoke(
      championController.Guess,
      authedRequest({ guess: "Ahri" }, user()),
    );

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedUser.updateById).not.toHaveBeenCalled();
    expect(mockedTracking.startRound).not.toHaveBeenCalled();
    expect(mockedNodeCache.deleteCache).not.toHaveBeenCalled();
  });

  it.each(comparedFields)(
    "answers 500 Internal server error after counting and recording a wrong guess whose guessed champion has a NULL %s",
    async (field) => {
      mockedChampion.findById.mockResolvedValue(ahri);
      mockedChampion.findByName.mockResolvedValue({ ...lux, [field]: null });

      const res = await invoke(
        championController.Guess,
        authedRequest({ guess: "Lux" }, user()),
      );

      expect(mockedRedis.increment).toHaveBeenCalledTimes(1);
      expect(mockedRedis.increment).toHaveBeenCalledWith(
        "userId:7:champion:guessCount",
      );
      expect(mockedTracking.recordGuess).toHaveBeenCalledTimes(1);
      expect(mockedTracking.recordGuess).toHaveBeenCalledWith({
        userId: USER_ID,
        gameType: "champion",
        targetId: 1,
        guessId: 3,
        isCorrect: false,
      });
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledTimes(1);
      expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
      expect(mockedRedis.getGuessCount).not.toHaveBeenCalled();
      expect(mockedUser.updateById).not.toHaveBeenCalled();
    },
  );

  it.each(comparedFields)(
    "answers 500 Internal server error after counting and recording a wrong guess when the target champion has a NULL %s",
    async (field) => {
      mockedChampion.findById.mockResolvedValue({ ...ahri, [field]: null });
      mockedChampion.findByName.mockResolvedValue(lux);

      const res = await invoke(
        championController.Guess,
        authedRequest({ guess: "Lux" }, user()),
      );

      expect(mockedRedis.increment).toHaveBeenCalledTimes(1);
      expect(mockedTracking.recordGuess).toHaveBeenCalledTimes(1);
      expect(mockedTracking.recordGuess).toHaveBeenCalledWith({
        userId: USER_ID,
        gameType: "champion",
        targetId: 1,
        guessId: 3,
        isCorrect: false,
      });
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledTimes(1);
      expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
      expect(mockedRedis.getGuessCount).not.toHaveBeenCalled();
      expect(mockedUser.updateById).not.toHaveBeenCalled();
    },
  );

  it("answers 500 Internal server error and solves nothing on a correct guess when the target has a NULL damageType", async () => {
    const ahriWithoutDamageType: champions = { ...ahri, damageType: null };
    mockedChampion.findById.mockResolvedValue(ahriWithoutDamageType);
    mockedChampion.findByName.mockResolvedValue(ahriWithoutDamageType);
    mockedRedis.getGuessCount.mockResolvedValue(4);
    mockedChampion.findAllIds.mockResolvedValue([1, 2]);
    mockedUser.getSolvedChampionIds.mockResolvedValue([]);

    const res = await invoke(
      championController.Guess,
      authedRequest({ guess: "Ahri" }, user()),
    );

    expect(mockedRedis.increment).toHaveBeenCalledTimes(1);
    expect(mockedTracking.recordGuess).toHaveBeenCalledWith({
      userId: USER_ID,
      gameType: "champion",
      targetId: 1,
      guessId: 1,
      isCorrect: true,
    });
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedUser.addSolvedChampion).not.toHaveBeenCalled();
    expect(mockedRedis.delete).not.toHaveBeenCalled();
    expect(mockedUser.updateById).not.toHaveBeenCalled();
    expect(mockedTracking.startRound).not.toHaveBeenCalled();
    expect(mockedNodeCache.deleteCache).not.toHaveBeenCalled();
  });

  it("logs the evaluated guess at debug with correct false on a wrong guess", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    mockedChampion.findById.mockResolvedValue(ahri);
    mockedChampion.findByName.mockResolvedValue(lux);
    mockedRedis.getGuessCount.mockResolvedValue(2);

    const res = await invoke(
      championController.Guess,
      fakeRequest(TOKEN, { guess: "Lux" }),
    );

    expect(debugSpy).toHaveBeenCalledTimes(1);
    expect(debugSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        game: "champion",
        userId: USER_ID,
        guess: "Lux",
        guessId: 3,
        target: "Ahri",
        targetId: 1,
        correct: false,
      }),
      "Guess evaluated",
    );
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "success", correctGuess: false }),
    );
  });

  it("logs correct true on a correct guess", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    mockedChampion.findById.mockResolvedValue(ahri);
    mockedChampion.findByName.mockResolvedValue(ahri);
    mockedRedis.getGuessCount.mockResolvedValue(4);
    mockedChampion.findAllIds.mockResolvedValue([1, 2]);
    mockedUser.getSolvedChampionIds.mockResolvedValue([]);

    await invoke(championController.Guess, fakeRequest(TOKEN, { guess: "Ahri" }));

    expect(debugSpy).toHaveBeenCalledTimes(1);
    expect(debugSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        game: "champion",
        userId: USER_ID,
        guess: "Ahri",
        guessId: 1,
        target: "Ahri",
        targetId: 1,
        correct: true,
      }),
      "Guess evaluated",
    );
  });

  it("does not log a guess when the guessed champion is unknown", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    mockedChampion.findById.mockResolvedValue(ahri);
    mockedChampion.findByName.mockResolvedValue(null);

    const res = await invoke(
      championController.Guess,
      fakeRequest(TOKEN, { guess: "Nobody" }),
    );

    expect(debugSpy).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Nothing found with that champion name",
    });
    expect(mockedTracking.recordGuess).not.toHaveBeenCalled();
  });

  it("never logs the token", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    mockedChampion.findById.mockResolvedValue(ahri);
    mockedChampion.findByName.mockResolvedValue(lux);
    mockedRedis.getGuessCount.mockResolvedValue(2);

    await invoke(championController.Guess, fakeRequest(TOKEN, { guess: "Lux" }));

    expect(debugSpy).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(debugSpy.mock.calls)).not.toContain(TOKEN);
  });

  it("logs the caught error at error when the champion pool is empty", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    mockedChampion.findById.mockResolvedValue(ahri);
    mockedChampion.findByName.mockResolvedValue(ahri);
    mockedRedis.getGuessCount.mockResolvedValue(4);
    mockedChampion.findAllIds.mockResolvedValue([]);
    mockedUser.getSolvedChampionIds.mockResolvedValue([]);

    const res = await invoke(
      championController.Guess,
      fakeRequest(TOKEN, { guess: "Ahri" }),
    );

    expectLoggedError();
    expect(errorSpy).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
  });

  it("does not log a guess when recordGuess rejects", async () => {
    const err = new Error("db");
    mockedUser.findByToken.mockResolvedValue(user());
    mockedChampion.findById.mockResolvedValue(ahri);
    mockedChampion.findByName.mockResolvedValue(lux);
    mockedTracking.recordGuess.mockRejectedValue(err);

    const res = await invoke(
      championController.Guess,
      fakeRequest(TOKEN, { guess: "Lux" }),
    );

    expectRecordGuessFailureLogged(res, err);
  });

  it("logs the evaluated guess after recordGuess", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    mockedChampion.findById.mockResolvedValue(ahri);
    mockedChampion.findByName.mockResolvedValue(lux);
    mockedRedis.getGuessCount.mockResolvedValue(2);

    const res = await invoke(
      championController.Guess,
      fakeRequest(TOKEN, { guess: "Lux" }),
    );

    expectDebugAfterRecordGuess();
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "success", correctGuess: false }),
    );
  });
});

describe("GuessSplash", () => {
  it("answers 500 Internal server error without counting the guess when the user has no current splash", async () => {
    mockedSkin.findById.mockRejectedValue(prismaNullIdError());
    mockedChampion.findByName.mockResolvedValue(ahri);

    const res = await invoke(
      championController.GuessSplash,
      authedRequest({ guess: "Ahri" }, user({ currentSplashSkinId: null })),
    );

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedRedis.increment).not.toHaveBeenCalled();
    expect(mockedTracking.recordGuess).not.toHaveBeenCalled();
  });

  it("moves the user to a skin of the one unsolved champion on a correct guess", async () => {
    mockedSkin.findById.mockResolvedValue(ahriSkin);
    mockedChampion.findByName.mockResolvedValue(ahri);
    mockedRedis.getGuessCount.mockResolvedValue(3);
    mockedChampion.findAllIds.mockResolvedValue([1, 2]);
    mockedUser.getSolvedSplashChampionIds.mockResolvedValue([]);
    mockedSkin.findByChampionId.mockResolvedValue([garenSkin]);

    const res = await invoke(
      championController.GuessSplash,
      authedRequest({ guess: "Ahri" }, user({ token: TOKEN.toUpperCase() })),
    );

    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(mockedSkin.findById).toHaveBeenCalledWith(40);
    expect(mockedRedis.increment).toHaveBeenCalledWith(
      "userId:7:splash:guessCount",
    );
    expect(mockedTracking.recordGuess).toHaveBeenCalledWith({
      userId: USER_ID,
      gameType: "splash",
      targetId: 1,
      targetVariantId: 40,
      guessId: 1,
      isCorrect: true,
    });
    expect(mockedUser.addSolvedSplash).toHaveBeenCalledWith(USER_ID, 1, 3);
    expect(mockedSkin.findByChampionId).toHaveBeenCalledWith(2);
    expect(mockedUser.updateById).toHaveBeenCalledWith(USER_ID, {
      currentSplashSkinId: 41,
      prestige: 0,
      score: { increment: 1 },
    });
    expect(mockedTracking.startRound).toHaveBeenCalledWith({
      userId: USER_ID,
      gameType: "splash",
      targetId: 2,
      targetVariantId: 41,
    });
    expect(mockedNodeCache.deleteCache).toHaveBeenCalledWith(`/user:${TOKEN}`);
    expect(mockedNodeCache.deleteCache).not.toHaveBeenCalledWith(
      `/user:${TOKEN.toUpperCase()}`,
    );
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      correctGuess: true,
      championKey: "Ahri",
      title: "the Nine-Tailed Fox",
      guessCount: 3,
    });
  });

  it("answers 500 Internal server error without a skin lookup or user change when the champion pool is empty", async () => {
    mockedSkin.findById.mockResolvedValue(ahriSkin);
    mockedChampion.findByName.mockResolvedValue(ahri);
    mockedRedis.getGuessCount.mockResolvedValue(3);
    mockedChampion.findAllIds.mockResolvedValue([]);
    mockedUser.getSolvedSplashChampionIds.mockResolvedValue([]);
    mockedSkin.findByChampionId.mockResolvedValue([garenSkin]);

    const res = await invoke(
      championController.GuessSplash,
      authedRequest({ guess: "Ahri" }, user()),
    );

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedSkin.findByChampionId).not.toHaveBeenCalled();
    expect(mockedUser.updateById).not.toHaveBeenCalled();
    expect(mockedTracking.startRound).not.toHaveBeenCalled();
  });

  it("logs the evaluated guess with the skin", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    mockedSkin.findById.mockResolvedValue(ahriSkin);
    mockedChampion.findByName.mockResolvedValue(ahri);
    mockedRedis.getGuessCount.mockResolvedValue(3);
    mockedChampion.findAllIds.mockResolvedValue([1, 2]);
    mockedUser.getSolvedSplashChampionIds.mockResolvedValue([]);
    mockedSkin.findByChampionId.mockResolvedValue([garenSkin]);

    await invoke(
      championController.GuessSplash,
      fakeRequest(TOKEN, { guess: "Ahri" }),
    );

    expect(debugSpy).toHaveBeenCalledTimes(1);
    expect(debugSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        game: "splash",
        userId: USER_ID,
        guess: "Ahri",
        guessId: 1,
        target: "Ahri",
        targetId: 1,
        targetVariantId: 40,
        skin: "Arcade Ahri",
        correct: true,
      }),
      "Guess evaluated",
    );
    expect(JSON.stringify(debugSpy.mock.calls)).not.toContain(TOKEN);
  });

  it("logs at error when the next champion has no skins", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    mockedSkin.findById.mockResolvedValue(ahriSkin);
    mockedChampion.findByName.mockResolvedValue(ahri);
    mockedRedis.getGuessCount.mockResolvedValue(3);
    mockedChampion.findAllIds.mockResolvedValue([1, 2]);
    mockedUser.getSolvedSplashChampionIds.mockResolvedValue([]);
    mockedSkin.findByChampionId.mockResolvedValue([]);

    const res = await invoke(
      championController.GuessSplash,
      fakeRequest(TOKEN, { guess: "Ahri" }),
    );

    expect(loggerErrorSpy).toHaveBeenCalledTimes(1);
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ championId: 2 }),
      expect.any(String),
    );
    expect(logSpy).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "No skins found for this champion",
    });
    expect(mockedUser.updateById).not.toHaveBeenCalled();
  });

  it("does not log a guess when the user has no current splash", async () => {
    mockedUser.findByToken.mockResolvedValue(
      user({ currentSplashSkinId: null }),
    );
    mockedSkin.findById.mockRejectedValue(prismaNullIdError());
    mockedChampion.findByName.mockResolvedValue(ahri);

    const res = await invoke(
      championController.GuessSplash,
      fakeRequest(TOKEN, { guess: "Ahri" }),
    );

    expect(debugSpy).not.toHaveBeenCalled();
    expectLoggedError();
    expect(errorSpy).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
  });

  it("does not log a guess when recordGuess rejects", async () => {
    const err = new Error("db");
    mockedUser.findByToken.mockResolvedValue(user());
    mockedSkin.findById.mockResolvedValue(ahriSkin);
    mockedChampion.findByName.mockResolvedValue(lux);
    mockedTracking.recordGuess.mockRejectedValue(err);

    const res = await invoke(
      championController.GuessSplash,
      fakeRequest(TOKEN, { guess: "Lux" }),
    );

    expectRecordGuessFailureLogged(res, err);
  });

  it("logs the evaluated guess after recordGuess", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    mockedSkin.findById.mockResolvedValue(ahriSkin);
    mockedChampion.findByName.mockResolvedValue(lux);
    mockedRedis.getGuessCount.mockResolvedValue(3);

    const res = await invoke(
      championController.GuessSplash,
      fakeRequest(TOKEN, { guess: "Lux" }),
    );

    expectDebugAfterRecordGuess();
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "success", correctGuess: false }),
    );
  });
});

describe("GetSplashArt", () => {
  it("answers No current splash art set for this user without a skin lookup when the user has none", async () => {
    const res = await invoke(
      championController.GetSplashArt,
      authedRequest(undefined, user({ currentSplashSkinId: null })),
    );

    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "No current splash art set for this user",
    });
    expect(mockedSkin.findById).not.toHaveBeenCalled();
  });

  it("answers the cached splash with X-CACHE HIT and its expiry", async () => {
    mockedSkin.findById.mockResolvedValue(ahriSkin);
    mockedNodeCache.checkCache.mockReturnValue(true);
    mockedNodeCache.getCache.mockReturnValue("c3BsYXNo");
    mockedNodeCache.getTtl.mockReturnValue(TTL);

    const res = await invoke(
      championController.GetSplashArt,
      authedRequest(undefined, user()),
    );

    expect(mockedSkin.findById).toHaveBeenCalledWith(40);
    expect(mockedNodeCache.checkCache).toHaveBeenCalledWith("Ahri_27.webp");
    expect(res.set).toHaveBeenCalledWith("X-CACHE", "HIT");
    expect(res.set).toHaveBeenCalledWith("X-CACHE-REMAINING", TTL_ISO);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      result: "c3BsYXNo",
    });
  });

  it("reads the splash from disk and re-caches it when the cache entry has no TTL", async () => {
    const file = Buffer.from("splash-file");
    const readFile = jest.spyOn(fsp, "readFile").mockResolvedValue(file);
    mockedSkin.findById.mockResolvedValue(ahriSkin);
    mockedNodeCache.checkCache.mockReturnValue(true);
    mockedNodeCache.getCache.mockReturnValue("c3BsYXNo");
    mockedNodeCache.getTtl.mockReturnValue(undefined);

    try {
      const res = await invoke(
        championController.GetSplashArt,
        authedRequest(undefined, user()),
      );

      expect(res.set).not.toHaveBeenCalledWith("X-CACHE", "HIT");
      expect(readFile).toHaveBeenCalledTimes(1);
      expect(readFile).toHaveBeenCalledWith(
        path.join(__dirname, "../../images/champions/splash", "Ahri_27.webp"),
      );
      expect(mockedNodeCache.saveCache).toHaveBeenCalledWith(
        "Ahri_27.webp",
        file.toString("base64"),
      );
      expect(res.status).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledTimes(1);
      expect(res.json).toHaveBeenCalledWith({
        status: "success",
        result: file.toString("base64"),
      });
    } finally {
      readFile.mockRestore();
    }
  });

  it("logs a missing image at error with the image name", async () => {
    const readFile = jest
      .spyOn(fsp, "readFile")
      .mockResolvedValue(undefined as never);
    mockedUser.findByToken.mockResolvedValue(user());
    mockedSkin.findById.mockResolvedValue(ahriSkin);
    mockedNodeCache.checkCache.mockReturnValue(false);

    try {
      const res = await invoke(
        championController.GetSplashArt,
        fakeRequest(TOKEN, undefined),
      );

      expect(loggerErrorSpy).toHaveBeenCalledTimes(1);
      expect(loggerErrorSpy).toHaveBeenCalledWith(
        expect.objectContaining({ imageName: "Ahri_27.webp" }),
        expect.any(String),
      );
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledTimes(1);
      expect(res.json).toHaveBeenCalledWith({
        status: "error",
        message: "File not found",
      });
      expect(logSpy).not.toHaveBeenCalled();
    } finally {
      readFile.mockRestore();
    }
  });

  it("logs a read failure at error with the caught err", async () => {
    const err = Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    const readFile = jest.spyOn(fsp, "readFile").mockRejectedValue(err);
    mockedUser.findByToken.mockResolvedValue(user());
    mockedSkin.findById.mockResolvedValue(ahriSkin);
    mockedNodeCache.checkCache.mockReturnValue(false);

    try {
      const res = await invoke(
        championController.GetSplashArt,
        fakeRequest(TOKEN, undefined),
      );

      expect(loggerErrorSpy).toHaveBeenCalledWith(
        expect.objectContaining({ err }),
        expect.any(String),
      );
      expect(errorSpy).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledTimes(1);
      expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    } finally {
      readFile.mockRestore();
    }
  });
});

describe("GuessAbility", () => {
  it("answers 500 Internal server error without counting the guess when the user has no current ability", async () => {
    mockedAbility.findById.mockRejectedValue(prismaNullIdError());
    mockedChampion.findByName.mockResolvedValue(ahri);

    const res = await invoke(
      championController.GuessAbility,
      authedRequest({ guess: "Ahri" }, user({ currentAbilityId: null })),
    );

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedRedis.increment).not.toHaveBeenCalled();
    expect(mockedTracking.recordGuess).not.toHaveBeenCalled();
  });

  it("matches the champion case-insensitively and moves the user to the one unsolved ability", async () => {
    mockedAbility.findById.mockResolvedValue(ahriQ);
    mockedChampion.findByName.mockResolvedValue(ahri);
    mockedRedis.getGuessCount.mockResolvedValue(5);
    mockedAbility.findAllIds.mockResolvedValue([5, 6]);
    mockedUser.getSolvedAbilityIds.mockResolvedValue([]);

    const res = await invoke(
      championController.GuessAbility,
      authedRequest({ guess: "ahri" }, user({ token: TOKEN.toUpperCase() })),
    );

    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(mockedAbility.findById.mock.calls[0]?.[0]).toBe(5);
    expect(mockedRedis.increment).toHaveBeenCalledWith(
      "userId:7:ability:guessCount",
    );
    expect(mockedTracking.recordGuess).toHaveBeenCalledWith({
      userId: USER_ID,
      gameType: "ability",
      targetId: 5,
      guessId: 1,
      isCorrect: true,
    });
    expect(mockedUser.addSolvedAbility).toHaveBeenCalledWith(USER_ID, 5, 5);
    expect(mockedUser.updateById).toHaveBeenCalledWith(USER_ID, {
      currentAbilityId: 6,
      prestige: 0,
      score: { increment: 1 },
    });
    expect(mockedTracking.startRound).toHaveBeenCalledWith({
      userId: USER_ID,
      gameType: "ability",
      targetId: 6,
    });
    expect(mockedNodeCache.deleteCache).toHaveBeenCalledWith(`/user:${TOKEN}`);
    expect(mockedNodeCache.deleteCache).not.toHaveBeenCalledWith(
      `/user:${TOKEN.toUpperCase()}`,
    );
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      correctGuess: true,
      abilityName: "Orb of Deception",
      name: "Ahri",
      championKey: "Ahri",
      guessCount: 5,
    });
  });

  it("answers 500 Internal server error and changes no user when the ability pool is empty", async () => {
    mockedAbility.findById.mockResolvedValue(ahriQ);
    mockedChampion.findByName.mockResolvedValue(ahri);
    mockedRedis.getGuessCount.mockResolvedValue(5);
    mockedAbility.findAllIds.mockResolvedValue([]);
    mockedUser.getSolvedAbilityIds.mockResolvedValue([]);

    const res = await invoke(
      championController.GuessAbility,
      authedRequest({ guess: "Ahri" }, user()),
    );

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedUser.updateById).not.toHaveBeenCalled();
    expect(mockedTracking.startRound).not.toHaveBeenCalled();
    expect(mockedNodeCache.deleteCache).not.toHaveBeenCalled();
  });

  it("answers 500 Internal server error after counting but without recording the guess when the target champion has a NULL name", async () => {
    mockedAbility.findById.mockResolvedValue({
      ...ahriQ,
      champion: { ...ahri, name: null },
    });
    mockedChampion.findByName.mockResolvedValue(ahri);

    const res = await invoke(
      championController.GuessAbility,
      authedRequest({ guess: "Ahri" }, user()),
    );

    expect(mockedRedis.increment).toHaveBeenCalledTimes(1);
    expect(mockedRedis.increment).toHaveBeenCalledWith(
      "userId:7:ability:guessCount",
    );
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedTracking.recordGuess).not.toHaveBeenCalled();
    expect(mockedRedis.getGuessCount).not.toHaveBeenCalled();
    expect(mockedUser.updateById).not.toHaveBeenCalled();
  });

  it("logs the evaluated guess with the ability", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    mockedAbility.findById.mockResolvedValue(ahriQ);
    mockedChampion.findByName.mockResolvedValue(ahri);
    mockedRedis.getGuessCount.mockResolvedValue(5);
    mockedAbility.findAllIds.mockResolvedValue([5, 6]);
    mockedUser.getSolvedAbilityIds.mockResolvedValue([]);

    await invoke(
      championController.GuessAbility,
      fakeRequest(TOKEN, { guess: "ahri" }),
    );

    expect(debugSpy).toHaveBeenCalledTimes(1);
    expect(debugSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        game: "ability",
        userId: USER_ID,
        guess: "ahri",
        guessId: 1,
        target: "Ahri",
        targetId: 5,
        ability: "Orb of Deception",
        abilityKey: "Q",
        correct: true,
      }),
      "Guess evaluated",
    );
    expect(JSON.stringify(debugSpy.mock.calls)).not.toContain(TOKEN);
  });

  it("does not log a guess when the target champion has a NULL name", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    mockedAbility.findById.mockResolvedValue({
      ...ahriQ,
      champion: { ...ahri, name: null },
    });
    mockedChampion.findByName.mockResolvedValue(ahri);

    const res = await invoke(
      championController.GuessAbility,
      fakeRequest(TOKEN, { guess: "Ahri" }),
    );

    expect(debugSpy).not.toHaveBeenCalled();
    expectLoggedError();
    expect(errorSpy).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
  });

  it("does not log a guess when recordGuess rejects", async () => {
    const err = new Error("db");
    mockedUser.findByToken.mockResolvedValue(user());
    mockedAbility.findById.mockResolvedValue(ahriQ);
    mockedChampion.findByName.mockResolvedValue(lux);
    mockedTracking.recordGuess.mockRejectedValue(err);

    const res = await invoke(
      championController.GuessAbility,
      fakeRequest(TOKEN, { guess: "Lux" }),
    );

    expectRecordGuessFailureLogged(res, err);
  });

  it("logs the evaluated guess after recordGuess", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    mockedAbility.findById.mockResolvedValue(ahriQ);
    mockedChampion.findByName.mockResolvedValue(lux);
    mockedRedis.getGuessCount.mockResolvedValue(5);

    const res = await invoke(
      championController.GuessAbility,
      fakeRequest(TOKEN, { guess: "Lux" }),
    );

    expectDebugAfterRecordGuess();
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "success", correctGuess: false }),
    );
  });
});

describe("GetAbilitySprite", () => {
  it("assigns the only ability, starts its round and answers the cached sprite when the user has none", async () => {
    mockedAbility.findAllIds.mockResolvedValue([5]);
    mockedUser.updateById.mockResolvedValue(user({ currentAbilityId: 5 }));
    mockedAbility.findById.mockResolvedValue(ahriQ);
    mockedNodeCache.checkCache.mockReturnValue(true);
    mockedNodeCache.getCache.mockReturnValue("c3ByaXRl");
    mockedNodeCache.getTtl.mockReturnValue(TTL);

    const res = await invoke(
      championController.GetAbilitySprite,
      authedRequest(undefined, user({ currentAbilityId: null })),
    );

    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(mockedUser.updateById).toHaveBeenCalledWith(USER_ID, {
      currentAbilityId: 5,
    });
    expect(mockedTracking.startRound).toHaveBeenCalledWith({
      userId: USER_ID,
      gameType: "ability",
      targetId: 5,
    });
    expect(mockedAbility.findById.mock.calls[0]?.[0]).toBe(5);
    expect(mockedNodeCache.checkCache).toHaveBeenCalledWith("Ahri_Q.webp");
    expect(res.set).toHaveBeenCalledWith("X-CACHE", "HIT");
    expect(res.set).toHaveBeenCalledWith("X-CACHE-REMAINING", TTL_ISO);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      result: "c3ByaXRl",
    });
  });

  it("reads the sprite from disk and re-caches it when the cache entry has no TTL", async () => {
    const file = Buffer.from("sprite-file");
    const readFile = jest.spyOn(fsp, "readFile").mockResolvedValue(file);
    mockedAbility.findById.mockResolvedValue(ahriQ);
    mockedNodeCache.checkCache.mockReturnValue(true);
    mockedNodeCache.getCache.mockReturnValue("c3BsYXNo");
    mockedNodeCache.getTtl.mockReturnValue(undefined);

    try {
      const res = await invoke(
        championController.GetAbilitySprite,
        authedRequest(undefined, user()),
      );

      expect(res.set).not.toHaveBeenCalledWith("X-CACHE", "HIT");
      expect(readFile).toHaveBeenCalledTimes(1);
      expect(readFile).toHaveBeenCalledWith(
        path.join(
          __dirname,
          "../../images/champions/abilities",
          "Ahri_Q.webp",
        ),
      );
      expect(mockedNodeCache.saveCache).toHaveBeenCalledWith(
        "Ahri_Q.webp",
        file.toString("base64"),
      );
      expect(res.status).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledTimes(1);
      expect(res.json).toHaveBeenCalledWith({
        status: "success",
        result: file.toString("base64"),
      });
    } finally {
      readFile.mockRestore();
    }
  });

  it("answers 500 Internal server error and assigns no ability when the ability pool is empty", async () => {
    mockedAbility.findAllIds.mockResolvedValue([]);

    const res = await invoke(
      championController.GetAbilitySprite,
      authedRequest(undefined, user({ currentAbilityId: null })),
    );

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
    expect(mockedUser.updateById).not.toHaveBeenCalled();
    expect(mockedTracking.startRound).not.toHaveBeenCalled();
  });
});
