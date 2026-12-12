import path from "path";
import sharp from "sharp";
import type {
  AbilityKey,
  abilities,
  champions,
  skins,
  users,
} from "../../generated/prisma";
import * as championController from "../../controllers/championController";
import * as userV2 from "../../models/v2/user";
import * as championV2 from "../../models/v2/champion";
import * as ability from "../../models/v2/ability";
import * as skin from "../../models/v2/skin";
import * as nodeCache from "../../middleware/cache";
import redisCache from "../../cache/cache";
import clueConfig from "../../configs/clues";

jest.mock("sharp", () => jest.fn());
jest.mock("../../models/v2/user");
jest.mock("../../models/v2/champion");
jest.mock("../../models/v2/ability");
jest.mock("../../models/v2/skin");
jest.mock("../../middleware/cache");
jest.mock("../../cache/cache");

const mockedSharp = jest.mocked(sharp);
const mockedUser = jest.mocked(userV2);
const mockedChampion = jest.mocked(championV2);
const mockedAbility = jest.mocked(ability);
const mockedSkin = jest.mocked(skin);
const mockedNodeCache = jest.mocked(nodeCache);
const mockedRedis = jest.mocked(redisCache);

interface FakeRequest {
  token: string | undefined;
  body: unknown;
  headers: Record<string, string>;
  path: string;
}

interface FakeResponse {
  status: jest.Mock;
  json: jest.Mock;
  set: jest.Mock;
}

interface FakeImage {
  metadata: jest.Mock;
  extract: jest.Mock;
  toBuffer: jest.Mock;
}

type Handler = (req: never, res: never) => unknown;

type SkinWithChampion = skins & { champion: champions };
type AbilityWithChampion = abilities & { champion: champions };

const TOKEN = "token-abcdefghij";
const USER_ID = 7;
const INTERNAL_ERROR = { status: "error", message: "Internal server error" };
const TOKEN_INVALID = { status: "error", message: "Token is invalid" };
const NOT_ENOUGH_GUESSES = {
  status: "success",
  clue: null,
  message: "Not enough guesses to unlock clue",
};
const TTL = Date.UTC(2026, 0, 1);
const TTL_ISO = "2026-01-01T00:00:00.000Z";
const CLUE_TTL_SECONDS = 3600 * 12;
const IMAGE = Buffer.from("clue-image-bytes");
const IMAGE_BASE64 = IMAGE.toString("base64");
const CACHED = "Y2FjaGVkLWNsdWU=";
const SPLASH_DIR = path.join(__dirname, "../../images/champions/splash");
const ABILITY_DIR = path.join(__dirname, "../../images/champions/abilities");

const fakeRequest = (token: string | undefined): FakeRequest => ({
  token,
  body: undefined,
  headers: {},
  path: "/api/clue",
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

const fakeImage = (): FakeImage => {
  const image: FakeImage = {
    metadata: jest.fn(),
    extract: jest.fn(),
    toBuffer: jest.fn(),
  };
  image.metadata.mockResolvedValue({ width: 1000, height: 800 });
  image.extract.mockReturnValue(image);
  image.toBuffer.mockResolvedValue(IMAGE);
  mockedSharp.mockReturnValue(image as never);
  return image;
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

const ahriSkinRow = (id: number, key: string, name: string): skins => ({
  id,
  championId: 1,
  name,
  key,
});

const ahriDefault = ahriSkinRow(39, "0", "Ahri");
const ahriArcade = ahriSkinRow(40, "27", "Arcade Ahri");
const ahriDynasty = ahriSkinRow(41, "1", "Dynasty Ahri");

const ahriAbility = (
  id: number,
  key: AbilityKey,
  name: string,
): abilities => ({
  id,
  championId: 1,
  name,
  key,
});

const ahriAbilities: abilities[] = [
  ahriAbility(5, "Q", "Orb of Deception"),
  ahriAbility(6, "W", "Fox-Fire"),
  ahriAbility(7, "E", "Charm"),
  ahriAbility(8, "R", "Spirit Rush"),
];

const ahriSplashWithChampion: SkinWithChampion = {
  ...ahriArcade,
  champion: ahri,
};

const ahriQWithChampion: AbilityWithChampion = {
  ...ahriAbility(5, "Q", "Orb of Deception"),
  champion: ahri,
};

const THURSDAY = new Date(2026, 0, 1, 12);

let errorSpy: jest.SpyInstance;
let logSpy: jest.SpyInstance;

beforeEach(() => {
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
  logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
});

afterEach(() => {
  jest.useRealTimers();
  errorSpy.mockRestore();
  logSpy.mockRestore();
  jest.resetAllMocks();
});

const unlockedChampionGame = (): void => {
  mockedUser.findByToken.mockResolvedValue(user());
  mockedRedis.getGuessCount.mockResolvedValue(100);
  mockedChampion.findById.mockResolvedValue(ahri);
};

const unlockedSplashGame = (): void => {
  mockedUser.findByToken.mockResolvedValue(user());
  mockedRedis.getGuessCount.mockResolvedValue(100);
  mockedSkin.findById.mockResolvedValue(ahriSplashWithChampion);
};

const unlockedAbilityGame = (): void => {
  mockedUser.findByToken.mockResolvedValue(user());
  mockedRedis.getGuessCount.mockResolvedValue(100);
  mockedAbility.findById.mockResolvedValue(ahriQWithChampion);
};

const useCacheHit = (ttl: number | undefined): void => {
  mockedNodeCache.checkCache.mockReturnValue(true);
  mockedNodeCache.getCache.mockReturnValue(CACHED);
  mockedNodeCache.getTtl.mockReturnValue(ttl);
};

interface ClueCase {
  name: string;
  handler: Handler;
  guessCountKey: string;
  threshold: number;
  unlock: () => void;
  stubImages: () => void;
  imageKey: string;
  imagePath: string;
  clueType: "splash_art" | "ability";
  notFoundMessage: string;
  cropped: boolean;
}

const clueCases: ClueCase[] = [
  {
    name: "GetSplashClueForChampionGame",
    handler: championController.GetSplashClueForChampionGame,
    guessCountKey: "userId:7:champion:guessCount",
    threshold: clueConfig.champion.splashClueThreshold,
    unlock: unlockedChampionGame,
    stubImages: () => {
      mockedSkin.findByChampionId.mockResolvedValue([ahriDefault, ahriArcade]);
    },
    imageKey: "clue_skin_Ahri_27.webp",
    imagePath: path.join(SPLASH_DIR, "Ahri_27.webp"),
    clueType: "splash_art",
    notFoundMessage: "Splash art not found",
    cropped: true,
  },
  {
    name: "GetAbilityClueForChampionGame",
    handler: championController.GetAbilityClueForChampionGame,
    guessCountKey: "userId:7:champion:guessCount",
    threshold: clueConfig.champion.abilityClueThreshold,
    unlock: unlockedChampionGame,
    stubImages: () => {
      mockedAbility.findByChampionId.mockResolvedValue(ahriAbilities);
    },
    imageKey: "clue_ability_Ahri_R.webp",
    imagePath: path.join(ABILITY_DIR, "Ahri_R.webp"),
    clueType: "ability",
    notFoundMessage: "Ability image not found",
    cropped: false,
  },
  {
    name: "GetAbilityClueForSplashGame",
    handler: championController.GetAbilityClueForSplashGame,
    guessCountKey: "userId:7:splash:guessCount",
    threshold: clueConfig.splash.abilityClueThreshold,
    unlock: unlockedSplashGame,
    stubImages: () => {
      mockedAbility.findByChampionId.mockResolvedValue(ahriAbilities);
    },
    imageKey: "clue_ability_Ahri_R.webp",
    imagePath: path.join(ABILITY_DIR, "Ahri_R.webp"),
    clueType: "ability",
    notFoundMessage: "Ability image not found",
    cropped: false,
  },
  {
    name: "GetSplashClueForAbilityGame",
    handler: championController.GetSplashClueForAbilityGame,
    guessCountKey: "userId:7:ability:guessCount",
    threshold: clueConfig.ability.splashClueThreshold,
    unlock: unlockedAbilityGame,
    stubImages: () => {
      mockedSkin.findByChampionId.mockResolvedValue([ahriDefault, ahriArcade]);
    },
    imageKey: "clue_skin_Ahri_27.webp",
    imagePath: path.join(SPLASH_DIR, "Ahri_27.webp"),
    clueType: "splash_art",
    notFoundMessage: "Splash art not found",
    cropped: true,
  },
];

describe.each(clueCases)("$name", (clue) => {
  it("answers Token is invalid without a user lookup when req.token is missing", async () => {
    const res = await invoke(clue.handler, fakeRequest(undefined));

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(TOKEN_INVALID);
    expect(res.status).not.toHaveBeenCalled();
    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(mockedRedis.getGuessCount).not.toHaveBeenCalled();
    expect(mockedNodeCache.checkCache).not.toHaveBeenCalled();
  });

  it("answers Token is invalid when no user matches the token", async () => {
    mockedUser.findByToken.mockResolvedValue(null);

    const res = await invoke(clue.handler, fakeRequest(TOKEN));

    expect(mockedUser.findByToken).toHaveBeenCalledWith(TOKEN);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(TOKEN_INVALID);
    expect(mockedRedis.getGuessCount).not.toHaveBeenCalled();
  });

  it("answers no clue one guess below the threshold", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    mockedRedis.getGuessCount.mockResolvedValue(clue.threshold - 1);

    const res = await invoke(clue.handler, fakeRequest(TOKEN));

    expect(mockedRedis.getGuessCount).toHaveBeenCalledWith(clue.guessCountKey);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(NOT_ENOUGH_GUESSES);
    expect(res.status).not.toHaveBeenCalled();
    expect(mockedNodeCache.checkCache).not.toHaveBeenCalled();
  });

  it("answers the cached clue with X-CACHE HIT and its expiry", async () => {
    jest.useFakeTimers({ now: THURSDAY });
    clue.unlock();
    clue.stubImages();
    useCacheHit(TTL);

    const res = await invoke(clue.handler, fakeRequest(TOKEN));

    expect(mockedNodeCache.checkCache).toHaveBeenCalledWith(clue.imageKey);
    expect(res.set).toHaveBeenCalledWith("X-CACHE", "HIT");
    expect(res.set).toHaveBeenCalledWith("X-CACHE-REMAINING", TTL_ISO);
    expect(mockedSharp).not.toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      clue: { type: clue.clueType, data: CACHED },
    });
  });

  it("builds the clue image, caches it for 12 hours and answers X-CACHE MISS on a cache miss", async () => {
    jest.useFakeTimers({ now: THURSDAY });
    clue.unlock();
    clue.stubImages();
    mockedNodeCache.checkCache.mockReturnValue(false);
    const image = fakeImage();

    const res = await invoke(clue.handler, fakeRequest(TOKEN));

    expect(mockedSharp).toHaveBeenCalledTimes(1);
    expect(mockedSharp).toHaveBeenCalledWith(clue.imagePath);
    if (clue.cropped) {
      expect(image.extract).toHaveBeenCalledWith({
        left: 250,
        top: 200,
        width: 500,
        height: 400,
      });
    } else {
      expect(image.extract).not.toHaveBeenCalled();
    }
    expect(mockedNodeCache.saveCache).toHaveBeenCalledWith(
      clue.imageKey,
      IMAGE_BASE64,
    );
    expect(mockedNodeCache.changeTTL).toHaveBeenCalledWith(
      clue.imageKey,
      CLUE_TTL_SECONDS,
    );
    expect(res.set).toHaveBeenCalledWith("X-CACHE", "MISS");
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      clue: { type: clue.clueType, data: IMAGE_BASE64 },
    });
  });

  it("builds the clue image instead of answering 500 when the cache entry has no TTL", async () => {
    jest.useFakeTimers({ now: THURSDAY });
    clue.unlock();
    clue.stubImages();
    useCacheHit(undefined);
    fakeImage();

    const res = await invoke(clue.handler, fakeRequest(TOKEN));

    expect(res.set).not.toHaveBeenCalledWith("X-CACHE", "HIT");
    expect(mockedSharp).toHaveBeenCalledWith(clue.imagePath);
    expect(mockedNodeCache.saveCache).toHaveBeenCalledWith(
      clue.imageKey,
      IMAGE_BASE64,
    );
    expect(mockedNodeCache.changeTTL).toHaveBeenCalledWith(
      clue.imageKey,
      CLUE_TTL_SECONDS,
    );
    expect(res.set).toHaveBeenCalledWith("X-CACHE", "MISS");
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      clue: { type: clue.clueType, data: IMAGE_BASE64 },
    });
  });

  it("answers 404 and caches nothing when the image cannot be read", async () => {
    jest.useFakeTimers({ now: THURSDAY });
    clue.unlock();
    clue.stubImages();
    mockedNodeCache.checkCache.mockReturnValue(false);
    const image = fakeImage();
    image.metadata.mockRejectedValue(new Error("Input file is missing"));
    image.toBuffer.mockRejectedValue(new Error("Input file is missing"));

    const res = await invoke(clue.handler, fakeRequest(TOKEN));

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: clue.notFoundMessage,
    });
    expect(mockedNodeCache.saveCache).not.toHaveBeenCalled();
  });

  it("answers 500 Internal server error when the guess count lookup fails", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    mockedRedis.getGuessCount.mockRejectedValue(new Error("redis down"));

    const res = await invoke(clue.handler, fakeRequest(TOKEN));

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(INTERNAL_ERROR);
  });
});

describe.each(clueCases.filter((clue) => clue.cropped))(
  "$name splash crop",
  (clue) => {
    it("answers 404 without cropping or caching when the image has no dimensions", async () => {
      clue.unlock();
      clue.stubImages();
      mockedNodeCache.checkCache.mockReturnValue(false);
      const image = fakeImage();
      image.metadata.mockResolvedValue({});

      const res = await invoke(clue.handler, fakeRequest(TOKEN));

      expect(mockedSharp).toHaveBeenCalledWith(clue.imagePath);
      expect(image.extract).not.toHaveBeenCalled();
      expect(image.toBuffer).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledTimes(1);
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledTimes(1);
      expect(res.json).toHaveBeenCalledWith({
        status: "error",
        message: "Splash art not found",
      });
      expect(res.set).not.toHaveBeenCalledWith("X-CACHE", "MISS");
      expect(mockedNodeCache.saveCache).not.toHaveBeenCalled();
      expect(mockedNodeCache.changeTTL).not.toHaveBeenCalled();
    });
  },
);

describe("GetSplashClueForChampionGame", () => {
  it("answers Champion not found when the current champion is missing", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    mockedRedis.getGuessCount.mockResolvedValue(100);
    mockedChampion.findById.mockResolvedValue(null);

    const res = await invoke(
      championController.GetSplashClueForChampionGame,
      fakeRequest(TOKEN),
    );

    expect(mockedChampion.findById).toHaveBeenCalledWith(1);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Champion not found",
    });
    expect(mockedSkin.findByChampionId).not.toHaveBeenCalled();
  });

  it("answers No skins found for this champion when the champion has no skins", async () => {
    unlockedChampionGame();
    mockedSkin.findByChampionId.mockResolvedValue([]);

    const res = await invoke(
      championController.GetSplashClueForChampionGame,
      fakeRequest(TOKEN),
    );

    expect(mockedSkin.findByChampionId).toHaveBeenCalledWith(1);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "No skins found for this champion",
    });
    expect(mockedNodeCache.checkCache).not.toHaveBeenCalled();
  });

  it("uses the first non-default skin", async () => {
    unlockedChampionGame();
    mockedSkin.findByChampionId.mockResolvedValue([
      ahriDefault,
      ahriDynasty,
      ahriArcade,
    ]);
    useCacheHit(TTL);

    await invoke(
      championController.GetSplashClueForChampionGame,
      fakeRequest(TOKEN),
    );

    expect(mockedNodeCache.checkCache).toHaveBeenCalledWith(
      "clue_skin_Ahri_1.webp",
    );
  });

  it("falls back to the default skin when the champion has no other skin", async () => {
    unlockedChampionGame();
    mockedSkin.findByChampionId.mockResolvedValue([ahriDefault]);
    useCacheHit(TTL);

    const res = await invoke(
      championController.GetSplashClueForChampionGame,
      fakeRequest(TOKEN),
    );

    expect(mockedNodeCache.checkCache).toHaveBeenCalledWith(
      "clue_skin_Ahri_0.webp",
    );
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      clue: { type: "splash_art", data: CACHED },
    });
  });
});

describe("GetAbilityClueForChampionGame", () => {
  it("answers Champion not found when the current champion is missing", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    mockedRedis.getGuessCount.mockResolvedValue(100);
    mockedChampion.findById.mockResolvedValue(null);

    const res = await invoke(
      championController.GetAbilityClueForChampionGame,
      fakeRequest(TOKEN),
    );

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Champion not found",
    });
    expect(mockedAbility.findByChampionId).not.toHaveBeenCalled();
  });

  it("answers No abilities found for this champion when the champion has none", async () => {
    unlockedChampionGame();
    mockedAbility.findByChampionId.mockResolvedValue([]);

    const res = await invoke(
      championController.GetAbilityClueForChampionGame,
      fakeRequest(TOKEN),
    );

    expect(mockedAbility.findByChampionId).toHaveBeenCalledWith(1);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "No abilities found for this champion",
    });
    expect(mockedNodeCache.checkCache).not.toHaveBeenCalled();
  });
});

describe("GetAbilityClueForSplashGame", () => {
  it("answers No current splash art set for this user without a skin lookup", async () => {
    mockedUser.findByToken.mockResolvedValue(
      user({ currentSplashSkinId: null }),
    );
    mockedRedis.getGuessCount.mockResolvedValue(100);

    const res = await invoke(
      championController.GetAbilityClueForSplashGame,
      fakeRequest(TOKEN),
    );

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "No current splash art set for this user",
    });
    expect(mockedSkin.findById).not.toHaveBeenCalled();
  });

  it("answers Splash art not found for this user when the skin is missing", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    mockedRedis.getGuessCount.mockResolvedValue(100);
    mockedSkin.findById.mockResolvedValue(null);

    const res = await invoke(
      championController.GetAbilityClueForSplashGame,
      fakeRequest(TOKEN),
    );

    expect(mockedSkin.findById).toHaveBeenCalledWith(40);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Splash art not found for this user",
    });
    expect(mockedAbility.findByChampionId).not.toHaveBeenCalled();
  });

  it("answers No abilities found for this champion when the champion has none", async () => {
    unlockedSplashGame();
    mockedAbility.findByChampionId.mockResolvedValue([]);

    const res = await invoke(
      championController.GetAbilityClueForSplashGame,
      fakeRequest(TOKEN),
    );

    expect(mockedAbility.findByChampionId).toHaveBeenCalledWith(1);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "No abilities found for this champion",
    });
  });
});

describe("GetSplashClueForAbilityGame", () => {
  it("answers No current ability set for this user without an ability lookup", async () => {
    mockedUser.findByToken.mockResolvedValue(user({ currentAbilityId: null }));
    mockedRedis.getGuessCount.mockResolvedValue(100);

    const res = await invoke(
      championController.GetSplashClueForAbilityGame,
      fakeRequest(TOKEN),
    );

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "No current ability set for this user",
    });
    expect(mockedAbility.findById).not.toHaveBeenCalled();
  });

  it("answers Ability not found for this user when the ability is missing", async () => {
    mockedUser.findByToken.mockResolvedValue(user());
    mockedRedis.getGuessCount.mockResolvedValue(100);
    mockedAbility.findById.mockResolvedValue(null);

    const res = await invoke(
      championController.GetSplashClueForAbilityGame,
      fakeRequest(TOKEN),
    );

    expect(mockedAbility.findById).toHaveBeenCalledWith(5);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Ability not found for this user",
    });
    expect(mockedSkin.findByChampionId).not.toHaveBeenCalled();
  });

  it("answers No skins found for this champion when the champion has no skins", async () => {
    unlockedAbilityGame();
    mockedSkin.findByChampionId.mockResolvedValue([]);

    const res = await invoke(
      championController.GetSplashClueForAbilityGame,
      fakeRequest(TOKEN),
    );

    expect(mockedSkin.findByChampionId).toHaveBeenCalledWith(1);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "No skins found for this champion",
    });
  });

  it("falls back to the default skin when the champion has no other skin", async () => {
    unlockedAbilityGame();
    mockedSkin.findByChampionId.mockResolvedValue([ahriDefault]);
    useCacheHit(TTL);

    await invoke(
      championController.GetSplashClueForAbilityGame,
      fakeRequest(TOKEN),
    );

    expect(mockedNodeCache.checkCache).toHaveBeenCalledWith(
      "clue_skin_Ahri_0.webp",
    );
  });
});

const abilityClueHandlers: [string, Handler, () => void][] = [
  [
    "GetAbilityClueForChampionGame",
    championController.GetAbilityClueForChampionGame,
    unlockedChampionGame,
  ],
  [
    "GetAbilityClueForSplashGame",
    championController.GetAbilityClueForSplashGame,
    unlockedSplashGame,
  ],
];

describe.each(abilityClueHandlers)(
  "%s ability of the day",
  (_name, handler, unlock) => {
    it.each([
      ["Monday", new Date(2026, 0, 5, 12), "Q"],
      ["Tuesday", new Date(2026, 0, 6, 12), "W"],
      ["Wednesday", new Date(2026, 0, 7, 12), "E"],
      ["Thursday", new Date(2026, 0, 8, 12), "R"],
      ["Friday", new Date(2026, 0, 9, 12), "Q"],
      ["Saturday", new Date(2026, 0, 10, 12), "W"],
      ["Sunday", new Date(2026, 0, 11, 12), "E"],
    ])("uses the %s ability key", async (_day, now, key) => {
      jest.useFakeTimers({ now });
      unlock();
      mockedAbility.findByChampionId.mockResolvedValue(ahriAbilities);
      useCacheHit(TTL);

      await invoke(handler, fakeRequest(TOKEN));

      expect(mockedNodeCache.checkCache).toHaveBeenCalledWith(
        `clue_ability_Ahri_${key}.webp`,
      );
    });

    it("falls back to the first ability when the champion has none for the day's key", async () => {
      jest.useFakeTimers({ now: THURSDAY });
      unlock();
      mockedAbility.findByChampionId.mockResolvedValue([
        ahriAbility(6, "W", "Fox-Fire"),
        ahriAbility(5, "Q", "Orb of Deception"),
      ]);
      useCacheHit(TTL);

      await invoke(handler, fakeRequest(TOKEN));

      expect(mockedNodeCache.checkCache).toHaveBeenCalledWith(
        "clue_ability_Ahri_W.webp",
      );
    });
  },
);

describe("GetClueConfig", () => {
  it("answers the clue config without a token", async () => {
    const res = await invoke(
      championController.GetClueConfig,
      fakeRequest(undefined),
    );

    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "success",
      config: { clue: clueConfig },
    });
    expect(mockedUser.findByToken).not.toHaveBeenCalled();
  });
});
