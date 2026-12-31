// Pins the HTTP behaviour of the game routes. Only repositories are mocked, so it holds
// whatever the layers above them look like.
import fs from "fs";
import path from "path";
import sharp from "sharp";
import request from "supertest";
import type {
  abilities,
  champions,
  skins,
  users,
} from "../../generated/prisma";
import app from "../../app";
import redisCache from "../../cache/cache";
import { logger } from "../../configs/logger";
import { GuessCountKeys } from "../../helpers/redisKeys";
import * as userV2 from "../../models/v2/user";
import * as championV2 from "../../models/v2/champion";
import * as itemV2 from "../../models/v2/item";
import * as oldItemV2 from "../../models/v2/oldItem";
import * as skin from "../../models/v2/skin";
import * as ability from "../../models/v2/ability";
import * as gameTracking from "../../models/v2/gameTracking";
import { txFixture } from "../helpers/fixtures";

jest.mock("../../models/v2/user");
jest.mock("../../models/v2/champion");
jest.mock("../../models/v2/item");
jest.mock("../../models/v2/oldItem");
jest.mock("../../models/v2/skin");
jest.mock("../../models/v2/ability");
jest.mock("../../models/v2/gameTracking");

const users_ = jest.mocked(userV2);
const champs = jest.mocked(championV2);
const items = jest.mocked(itemV2);
const oldItems = jest.mocked(oldItemV2);
const skinRepo = jest.mocked(skin);
const abilityRepo = jest.mocked(ability);
const tracking = jest.mocked(gameTracking);

const USER_ID = 4242;
const AUTH = "Bearer contract-token-value";
const IMAGES = path.resolve(__dirname, "../../images/champions");
const CHAMPION_KEY = "ContractChamp";

const user = (overrides: Partial<users> = {}): users => ({
  id: USER_ID,
  nickname: "Anonymous",
  token: "contract-token-value",
  currentChampion: 1,
  timestamp: "1/1/2026",
  prestige: 2,
  score: 3,
  country: null,
  currentItemId: 3001,
  currentOldItemId: 12,
  currentSplashSkinId: 40,
  currentAbilityId: 5,
  ...overrides,
});

const champion = (overrides: Partial<champions> = {}): champions => ({
  id: 1,
  name: "Ahri",
  championKey: CHAMPION_KEY,
  title: "the Nine-Tailed Fox",
  resource: "Mana",
  skinCount: 2,
  position: "Middle",
  gender: 2,
  rangeType: "Ranged",
  region: "Ionia",
  released: "2011",
  genre: "Mage",
  damageType: "Magic",
  ...overrides,
});

const other = champion({
  id: 2,
  name: "Garen",
  championKey: "Garen",
  position: "Top",
  rangeType: "Melee",
  region: "Demacia",
  released: "2009",
  genre: "Fighter",
  damageType: "Physical",
  resource: "None",
  gender: 1,
});

const skinRow = (key: string, id = 40): skins & { champion: champions } => ({
  id,
  championId: 1,
  name: `skin ${key}`,
  key,
  champion: champion(),
});

const abilityRow = (
  key: abilities["key"],
  id = 5,
): abilities & { champion: champions } => ({
  id,
  championId: 1,
  name: `ability ${key}`,
  key,
  champion: champion(),
});

const get = (route: string) =>
  request(app).get(`/api${route}`).set("Authorization", AUTH);
const put = (route: string) =>
  request(app).put(`/api${route}`).set("Authorization", AUTH);
const guess = (route: string, value: string) =>
  request(app)
    .post(`/api${route}`)
    .set("Authorization", AUTH)
    .send({ guess: value });

const written: string[] = [];
const writeImage = async (dir: "splash" | "abilities", name: string) => {
  fs.mkdirSync(path.join(IMAGES, dir), { recursive: true });
  const file = path.join(IMAGES, dir, name);
  await sharp({
    create: { width: 20, height: 10, channels: 3, background: "red" },
  })
    .webp()
    .toFile(file);
  written.push(file);
};

beforeAll(async () => {
  await writeImage("splash", `${CHAMPION_KEY}_1.webp`);
  await writeImage("abilities", `${CHAMPION_KEY}_Q.webp`);
});

afterAll(() => {
  written.forEach((file) => fs.rmSync(file, { force: true }));
});

afterEach(() => {
  jest.restoreAllMocks();
});

beforeEach(async () => {
  jest.resetAllMocks();
  jest.spyOn(logger, "error").mockImplementation(() => undefined);
  users_.findByToken.mockResolvedValue(user());
  users_.updateById.mockResolvedValue(user());
  users_.withLockedUser.mockImplementation(async (_id, work) =>
    work(txFixture, user()),
  );
  tracking.recordGuess.mockResolvedValue(undefined as never);
  tracking.startRound.mockResolvedValue(undefined as never);
  await redisCache.flush();
});

const champion_ = {
  route: "/guess",
  key: GuessCountKeys.champion(USER_ID),
  type: "champion",
};

describe("POST /guess", () => {
  beforeEach(() => {
    champs.findById.mockResolvedValue(champion());
    champs.findByName.mockImplementation(async (name) =>
      name === "Ahri" ? champion() : name === "Garen" ? other : null,
    );
  });

  it("answers a wrong guess with the guessed properties and similarities", async () => {
    const res = await guess(champion_.route, "Garen");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: "success",
      correctGuess: false,
      guessCount: 1,
      properties: [
        {
          guessedChampion: "Garen",
          championKey: "Garen",
          resource: "None",
          gender: 1,
          position: "Top",
          rangeType: "Melee",
          region: "Demacia",
          releaseYear: "2009",
          genre: "Fighter",
          damageType: "Physical",
        },
        {
          sameResource: false,
          sameGender: false,
          sameReleaseYear: ">",
          samePosition: false,
          sameRangeType: false,
          sameRegion: false,
          sameGenre: false,
          sameDamageType: false,
        },
      ],
    });
    expect(tracking.recordGuess).toHaveBeenCalledWith(
      {
        userId: USER_ID,
        gameType: "champion",
        targetId: 1,
        guessId: 2,
        isCorrect: false,
      },
      txFixture,
    );
    expect(users_.updateById).not.toHaveBeenCalled();
  });

  it("saves a correct guess and starts a round on an unsolved champion", async () => {
    champs.findAllIds.mockResolvedValue([1, 2, 3]);
    users_.getSolvedChampionIds.mockResolvedValue([2]);

    const res = await guess(champion_.route, "Ahri");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: "success",
      correctGuess: true,
      title: "the Nine-Tailed Fox",
      guessCount: 1,
    });
    expect(users_.addSolvedChampion).toHaveBeenCalledWith(
      USER_ID,
      1,
      1,
      txFixture,
    );
    expect(users_.clearSolvedChampions).not.toHaveBeenCalled();
    expect(users_.updateById).toHaveBeenCalledWith(
      USER_ID,
      {
        currentChampion: 3,
        score: { increment: 1 },
      },
      txFixture,
    );
    expect(tracking.startRound).toHaveBeenCalledWith(
      {
        userId: USER_ID,
        gameType: "champion",
        targetId: 3,
      },
      txFixture,
    );
    expect(await redisCache.getGuessCount(champion_.key)).toBe(0);
  });

  it("raises prestige, clears the solved list and moves on after the last champion", async () => {
    champs.findAllIds.mockResolvedValue([1, 2]);
    users_.getSolvedChampionIds.mockResolvedValue([2]);
    jest.spyOn(Math, "random").mockReturnValueOnce(0);

    await guess(champion_.route, "Ahri");

    expect(users_.clearSolvedChampions).toHaveBeenCalledWith(
      USER_ID,
      txFixture,
    );
    expect(users_.updateById).toHaveBeenCalledWith(
      USER_ID,
      {
        currentChampion: 2,
        prestige: { increment: 1 },
        score: { increment: 1 },
      },
      txFixture,
    );
  });

  it("answers 200 with an error for an unknown name without counting it", async () => {
    const res = await guess(champion_.route, "Nobody");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: "error",
      message: "Nothing found with that champion name",
    });
    expect(await redisCache.getGuessCount(champion_.key)).toBe(0);
    expect(tracking.recordGuess).not.toHaveBeenCalled();
  });

  it("answers Token is invalid when the current champion is gone", async () => {
    champs.findById.mockResolvedValue(null);

    const res = await guess(champion_.route, "Ahri");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "error", message: "Token is invalid" });
  });

  it("answers 500 when a champion lacks a compared property", async () => {
    champs.findById.mockResolvedValue(champion({ region: null }));

    const res = await guess(champion_.route, "Garen");

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      status: "error",
      message: "Internal server error",
    });
  });

  it("answers 401 for an unknown token and 400 for a missing guess", async () => {
    const missing = await request(app)
      .post("/api/guess")
      .set("Authorization", AUTH)
      .send({});
    expect(missing.status).toBe(400);
    expect(missing.body).toEqual({
      status: "error",
      message: "Guess is required",
    });

    users_.findByToken.mockResolvedValue(null);
    const unknown = await guess("/guess", "Ahri");
    expect(unknown.status).toBe(401);
    expect(unknown.body).toEqual({
      status: "error",
      message: "Token is invalid",
    });
  });
});

describe("POST /splash", () => {
  beforeEach(() => {
    skinRepo.findById.mockResolvedValue(skinRow("1"));
    champs.findByName.mockImplementation(async (name) =>
      name === "Ahri" ? champion() : name === "Garen" ? other : null,
    );
    champs.findAllIds.mockResolvedValue([1, 2]);
    users_.getSolvedSplashChampionIds.mockResolvedValue([]);
  });

  it("answers a wrong guess", async () => {
    const res = await guess("/splash", "Garen");

    expect(res.body).toEqual({
      status: "success",
      correctGuess: false,
      championKey: "Garen",
      name: "Garen",
      guessCount: 1,
    });
    expect(tracking.recordGuess).toHaveBeenCalledWith(
      {
        userId: USER_ID,
        gameType: "splash",
        targetId: 1,
        targetVariantId: 40,
        guessId: 2,
        isCorrect: false,
      },
      txFixture,
    );
  });

  it("saves a correct guess and picks a skin of an unsolved champion", async () => {
    skinRepo.findByChampionId.mockResolvedValue([skinRow("3", 77)]);

    const res = await guess("/splash", "Ahri");

    expect(res.body).toEqual({
      status: "success",
      correctGuess: true,
      championKey: CHAMPION_KEY,
      title: "the Nine-Tailed Fox",
      guessCount: 1,
    });
    expect(users_.addSolvedSplash).toHaveBeenCalledWith(
      USER_ID,
      1,
      1,
      txFixture,
    );
    expect(skinRepo.findByChampionId).toHaveBeenCalledWith(2);
    expect(users_.updateById).toHaveBeenCalledWith(
      USER_ID,
      {
        currentSplashSkinId: 77,
        score: { increment: 1 },
      },
      txFixture,
    );
    expect(tracking.startRound).toHaveBeenCalledWith(
      {
        userId: USER_ID,
        gameType: "splash",
        targetId: 2,
        targetVariantId: 77,
      },
      txFixture,
    );
  });

  it("answers an error when the next champion has no skins", async () => {
    skinRepo.findByChampionId.mockResolvedValue([]);

    const res = await guess("/splash", "Ahri");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: "error",
      message: "No skins found for this champion",
    });
    expect(users_.updateById).not.toHaveBeenCalled();
  });

  it("answers an error for an unknown name and for a missing target", async () => {
    const unknown = await guess("/splash", "Nobody");
    expect(unknown.body).toEqual({
      status: "error",
      message: "Nothing found with that champion name",
    });

    skinRepo.findById.mockResolvedValue(null);
    const gone = await guess("/splash", "Ahri");
    expect(gone.body).toEqual({
      status: "error",
      message: "Token is invalid",
    });
  });

  it("answers 500 when the user has no current splash", async () => {
    users_.findByToken.mockResolvedValue(user({ currentSplashSkinId: null }));

    expect((await guess("/splash", "Ahri")).status).toBe(500);
  });
});

describe("POST /ability", () => {
  beforeEach(() => {
    abilityRepo.findById.mockResolvedValue(abilityRow("Q"));
    champs.findByName.mockImplementation(async (name) =>
      name.toLowerCase() === "ahri"
        ? champion()
        : name === "Garen"
          ? other
          : null,
    );
    abilityRepo.findAllIds.mockResolvedValue([5, 6]);
    users_.getSolvedAbilityIds.mockResolvedValue([]);
  });

  it("answers a wrong guess", async () => {
    const res = await guess("/ability", "Garen");

    expect(res.body).toEqual({
      status: "success",
      correctGuess: false,
      name: "Garen",
      championKey: "Garen",
      guessCount: 1,
    });
  });

  it("accepts a correct guess in any case", async () => {
    const res = await guess("/ability", "AHRI");

    expect(res.body).toEqual({
      status: "success",
      correctGuess: true,
      abilityName: "ability Q",
      name: "Ahri",
      championKey: CHAMPION_KEY,
      guessCount: 1,
    });
    expect(users_.addSolvedAbility).toHaveBeenCalledWith(
      USER_ID,
      5,
      1,
      txFixture,
    );
    expect(users_.updateById).toHaveBeenCalledWith(
      USER_ID,
      {
        currentAbilityId: 6,
        score: { increment: 1 },
      },
      txFixture,
    );
  });

  it("answers an error for an unknown name", async () => {
    expect((await guess("/ability", "Nobody")).body).toEqual({
      status: "error",
      message: "Nothing found with that champion name",
    });
  });
});

describe("POST /item and /oldItem", () => {
  const item = (itemId: number, name: string) => ({
    id: itemId,
    itemId,
    name,
  });
  const oldItem = (id: number, name: string) => ({
    id,
    name,
    old_item_key: `old-${id}`,
  });

  beforeEach(() => {
    items.findByItemId.mockResolvedValue(item(3001, "Abyssal Mask"));
    items.findByName.mockImplementation((async (name: string) =>
      name === "Abyssal Mask"
        ? item(3001, name)
        : name === "Boots"
          ? item(1001, name)
          : null) as never);
    items.findAllItemIds.mockResolvedValue([3001, 1001]);
    users_.getSolvedItemIds.mockResolvedValue([]);
    oldItems.findById.mockResolvedValue(oldItem(12, "Atma"));
    oldItems.findByName.mockImplementation((async (name: string) =>
      name === "Atma"
        ? oldItem(12, name)
        : name === "Zeal"
          ? oldItem(13, name)
          : null) as never);
    oldItems.findAllIds.mockResolvedValue([12, 13]);
    users_.getSolvedOldItemIds.mockResolvedValue([]);
  });

  it("answers a wrong item and old item guess", async () => {
    expect((await guess("/item", "Boots")).body).toEqual({
      status: "success",
      correctGuess: false,
      itemId: 1001,
      name: "Boots",
      guessCount: 1,
    });
    expect((await guess("/oldItem", "Zeal")).body).toEqual({
      status: "success",
      correctGuess: false,
      itemId: "old-13",
      name: "Zeal",
      guessCount: 1,
    });
  });

  it("saves a correct item guess", async () => {
    const res = await guess("/item", "Abyssal Mask");

    expect(res.body).toEqual({
      status: "success",
      correctGuess: true,
      name: "Abyssal Mask",
      itemId: 3001,
      guessCount: 1,
    });
    expect(users_.addSolvedItem).toHaveBeenCalledWith(
      USER_ID,
      3001,
      1,
      txFixture,
    );
    expect(users_.updateById).toHaveBeenCalledWith(
      USER_ID,
      {
        currentItemId: 1001,
        score: { increment: 1 },
      },
      txFixture,
    );
  });

  it("saves a correct old item guess", async () => {
    const res = await guess("/oldItem", "Atma");

    expect(res.body).toEqual({
      status: "success",
      correctGuess: true,
      itemId: "old-12",
      name: "Atma",
      guessCount: 1,
    });
    expect(users_.addSolvedOldItem).toHaveBeenCalledWith(
      USER_ID,
      12,
      1,
      txFixture,
    );
    expect(users_.updateById).toHaveBeenCalledWith(
      USER_ID,
      {
        currentOldItemId: 13,
        score: { increment: 1 },
      },
      txFixture,
    );
  });

  it("answers each mode's own unknown-name message", async () => {
    expect((await guess("/item", "Nope")).body).toEqual({
      status: "error",
      message: "No item with that name",
    });
    expect((await guess("/oldItem", "Nope")).body).toEqual({
      status: "error",
      message: "Nothing found with that item name",
    });
  });
});

describe("clues", () => {
  const locked = {
    status: "success",
    clue: null,
    message: "Not enough guesses to unlock clue",
  };
  const unlock = (key: string) => redisCache.set(key, 50, 60);

  beforeEach(() => {
    champs.findById.mockResolvedValue(champion());
    skinRepo.findById.mockResolvedValue(skinRow("1"));
    skinRepo.findByChampionId.mockResolvedValue([skinRow("0"), skinRow("1")]);
    abilityRepo.findById.mockResolvedValue(abilityRow("Q"));
    abilityRepo.findByChampionId.mockResolvedValue([abilityRow("Q")]);
  });

  const clues = [
    ["/clue/champion/splash", GuessCountKeys.champion, "splash_art"],
    ["/clue/champion/ability", GuessCountKeys.champion, "ability"],
    ["/clue/splash/ability", GuessCountKeys.splash, "ability"],
    ["/clue/ability/splash", GuessCountKeys.ability, "splash_art"],
  ] as const;

  it.each(clues)("%s is locked without a guess count", async (route) => {
    const res = await get(route);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(locked);
  });

  it.each(clues)("%s unlocks an image", async (route, key, type) => {
    await unlock(key(USER_ID));

    const res = await get(route);

    expect(res.body.status).toBe("success");
    expect(res.body.clue.type).toBe(type);
    expect(res.body.clue.data.length).toBeGreaterThan(0);
    expect((await get(route)).headers["x-cache"]).toBe("HIT");
  });

  it("answers 404 when the splash or ability image is missing", async () => {
    champs.findById.mockResolvedValue(champion({ championKey: "Missing" }));
    await unlock(GuessCountKeys.champion(USER_ID));

    const splash = await get("/clue/champion/splash");
    expect(splash.status).toBe(404);
    expect(splash.body.message).toBe("Splash art not found");

    const abilityClue = await get("/clue/champion/ability");
    expect(abilityClue.status).toBe(404);
    expect(abilityClue.body.message).toBe("Ability image not found");
  });

  it("answers an error for a champion without skins or abilities", async () => {
    skinRepo.findByChampionId.mockResolvedValue([]);
    abilityRepo.findByChampionId.mockResolvedValue([]);
    await unlock(GuessCountKeys.champion(USER_ID));

    expect((await get("/clue/champion/splash")).body).toEqual({
      status: "error",
      message: "No skins found for this champion",
    });
    expect((await get("/clue/champion/ability")).body).toEqual({
      status: "error",
      message: "No abilities found for this champion",
    });
  });

  it("answers an error for missing targets", async () => {
    champs.findById.mockResolvedValue(null);
    skinRepo.findById.mockResolvedValue(null);
    abilityRepo.findById.mockResolvedValue(null);
    await Promise.all(clues.map(([, key]) => unlock(key(USER_ID))));

    expect((await get("/clue/champion/splash")).body.message).toBe(
      "Champion not found",
    );
    expect((await get("/clue/splash/ability")).body.message).toBe(
      "Splash art not found for this user",
    );
    expect((await get("/clue/ability/splash")).body.message).toBe(
      "Ability not found for this user",
    );

    users_.findByToken.mockResolvedValue(
      user({ currentSplashSkinId: null, currentAbilityId: null }),
    );
    expect((await get("/clue/splash/ability")).body.message).toBe(
      "No current splash art set for this user",
    );
    expect((await get("/clue/ability/splash")).body.message).toBe(
      "No current ability set for this user",
    );
  });
});

describe("GET /splash and /ability", () => {
  it("sends the splash art and then serves it from the cache", async () => {
    skinRepo.findById.mockResolvedValue(skinRow("1"));

    const first = await get("/splash");
    const second = await get("/splash");

    expect(first.body.status).toBe("success");
    expect(second.body).toEqual(first.body);
    expect(second.headers["x-cache"]).toBe("HIT");
  });

  it("answers an error without a splash and 500 for a missing file", async () => {
    skinRepo.findById.mockResolvedValue(null);
    expect((await get("/splash")).body.message).toBe(
      "Splash art not found for this user",
    );

    skinRepo.findById.mockResolvedValue(skinRow("99"));
    expect((await get("/splash")).status).toBe(500);

    users_.findByToken.mockResolvedValue(user({ currentSplashSkinId: null }));
    expect((await get("/splash")).body.message).toBe(
      "No current splash art set for this user",
    );
  });

  it("assigns a random ability to a user without one", async () => {
    users_.findByToken.mockResolvedValue(user({ currentAbilityId: null }));
    users_.updateById.mockResolvedValue(user({ currentAbilityId: 5 }));
    abilityRepo.findAllIds.mockResolvedValue([5]);
    abilityRepo.findById.mockResolvedValue(abilityRow("Q"));

    const res = await get("/ability");

    expect(res.body.status).toBe("success");
    expect(users_.updateById).toHaveBeenCalledWith(USER_ID, {
      currentAbilityId: 5,
    });
    expect(tracking.startRound).toHaveBeenCalledWith({
      userId: USER_ID,
      gameType: "ability",
      targetId: 5,
    });
  });

  it("answers an error for a missing ability", async () => {
    abilityRepo.findById.mockResolvedValue(null);

    expect((await get("/ability")).body.message).toBe(
      "Ability not found for this user",
    );
  });
});

describe("rerolls", () => {
  const cases = [
    {
      route: "/user/champion",
      type: "champion",
      key: GuessCountKeys.champion,
      update: { currentChampion: 3 },
      message: "Changed guess to champion game",
    },
    {
      route: "/user/item",
      type: "item",
      key: GuessCountKeys.item,
      update: { currentItemId: 3 },
      message: "Changed item guess",
    },
    {
      route: "/user/oldItem",
      type: "oldItem",
      key: GuessCountKeys.oldItem,
      update: { currentOldItemId: 3 },
      message: "Changed old item guess",
    },
    {
      route: "/user/ability",
      type: "ability",
      key: GuessCountKeys.ability,
      update: { currentAbilityId: 3 },
      message: "Changed ability guess",
    },
  ];

  beforeEach(() => {
    champs.findAllIds.mockResolvedValue([1, 3]);
    items.findAllItemIds.mockResolvedValue([1, 3]);
    oldItems.findAllIds.mockResolvedValue([1, 3]);
    abilityRepo.findAllIds.mockResolvedValue([1, 3]);
    users_.getSolvedChampionIds.mockResolvedValue([1]);
    users_.getSolvedSplashChampionIds.mockResolvedValue([1]);
    users_.getSolvedItemIds.mockResolvedValue([1]);
    users_.getSolvedOldItemIds.mockResolvedValue([1]);
    users_.getSolvedAbilityIds.mockResolvedValue([1]);
  });

  it.each(cases)(
    "PUT $route gives up the round and picks an unsolved target",
    async ({ route, type, key, update, message }) => {
      await redisCache.set(key(USER_ID), 4, 60);

      const res = await put(route);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: "success", message });
      expect(tracking.markCurrentRoundAsGaveUp).toHaveBeenCalledWith(
        {
          userId: USER_ID,
          gameType: type,
        },
        txFixture,
      );
      expect(users_.updateById).toHaveBeenCalledWith(
        USER_ID,
        update,
        txFixture,
      );
      expect(tracking.startRound).toHaveBeenCalledWith(
        {
          userId: USER_ID,
          gameType: type,
          targetId: 3,
        },
        txFixture,
      );
      expect(await redisCache.getGuessCount(key(USER_ID))).toBe(0);
    },
  );

  it("PUT /user/splash picks a skin of the new champion", async () => {
    skinRepo.findByChampionId.mockResolvedValue([skinRow("2", 88)]);

    const res = await put("/user/splash");

    expect(res.body).toEqual({
      status: "success",
      message: "Changed splash guess",
    });
    expect(users_.updateById).toHaveBeenCalledWith(
      USER_ID,
      {
        currentSplashSkinId: 88,
      },
      txFixture,
    );
    expect(tracking.startRound).toHaveBeenCalledWith(
      {
        userId: USER_ID,
        gameType: "splash",
        targetId: 3,
        targetVariantId: 88,
      },
      txFixture,
    );
  });

  it("PUT /user/splash answers an error without skins", async () => {
    skinRepo.findByChampionId.mockResolvedValue([]);

    const res = await put("/user/splash");

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("No skins found for this champion");
    expect(tracking.markCurrentRoundAsGaveUp).not.toHaveBeenCalled();
  });
});

describe("GET /config", () => {
  it("answers the clue thresholds", async () => {
    const res = await request(app).get("/api/config");

    expect(res.body.status).toBe("success");
    expect(res.body.config.clue.champion).toEqual({
      abilityClueThreshold: 5,
      splashClueThreshold: 12,
    });
  });
});
