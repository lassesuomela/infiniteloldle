import sharp from "sharp";
import redisCache from "../../../cache/cache";
import { logger } from "../../../configs/logger";
import * as cache from "../../../middleware/cache";
import * as ability from "../../../models/v2/ability";
import * as champion from "../../../models/v2/champion";
import * as skin from "../../../models/v2/skin";
import { abilityOfDay } from "../../../services/clues/abilityOfDay";
import {
  abilityClueImage,
  splashClueImage,
} from "../../../services/clues/clueImages";
import {
  abilitySplashClue,
  championAbilityClue,
  championSplashClue,
  getClue,
  splashAbilityClue,
} from "../../../services/clues/clues";
import { NotFoundError } from "../../../services/errors";
import { championFixture, userFixture } from "../../helpers/fixtures";

jest.mock("sharp");
jest.mock("../../../cache/cache");
jest.mock("../../../middleware/cache");
jest.mock("../../../models/v2/ability");
jest.mock("../../../models/v2/champion");
jest.mock("../../../models/v2/skin");

const mockedSharp = jest.mocked(sharp);
const redis = jest.mocked(redisCache);
const nodeCache = jest.mocked(cache);
const skins = jest.mocked(skin);
const abilities = jest.mocked(ability);

const subject = championFixture();
const toBuffer = jest.fn();
const extract = jest.fn();
const metadata = jest.fn();

const skinsWithKeys = (...keys: string[]) =>
  keys.map((key, id) => ({ id, championId: 1, name: key, key }));
const abilitiesWithKeys = (...keys: ("P" | "Q" | "W" | "E" | "R")[]) =>
  keys.map((key, id) => ({ id, championId: 1, name: key, key }));

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(logger, "error").mockImplementation(() => undefined);
  toBuffer.mockResolvedValue(Buffer.from("image"));
  extract.mockReturnValue({ toBuffer });
  metadata.mockResolvedValue({ width: 20, height: 10 });
  mockedSharp.mockReturnValue({ metadata, extract, toBuffer } as never);
  skins.findByChampionId.mockResolvedValue(skinsWithKeys("0", "3", "4"));
  abilities.findByChampionId.mockResolvedValue(abilitiesWithKeys("Q"));
});

describe("getClue", () => {
  it.each([
    ["champion splash", championSplashClue],
    ["champion ability", championAbilityClue],
    ["splash ability", splashAbilityClue],
    ["ability splash", abilitySplashClue],
  ])("keeps the %s clue locked one guess early", async (_, clue) => {
    redis.getGuessCount.mockResolvedValue(clue.threshold - 1);

    await expect(getClue(clue, userFixture())).resolves.toBeNull();
    expect(jest.mocked(champion).findById).not.toHaveBeenCalled();
    expect(skins.findById).not.toHaveBeenCalled();
    expect(abilities.findById).not.toHaveBeenCalled();
  });

  describe("for a new player with extra help", () => {
    const helped = userFixture({ id: 8, score: 0, timestamp: "2/3/2027" });

    beforeEach(() => {
      process.env["NEW_PLAYER_HELP_SINCE"] = "2027-02-01";
      jest.mocked(champion).findById.mockResolvedValue(subject);
    });

    afterEach(() => {
      delete process.env["NEW_PLAYER_HELP_SINCE"];
    });

    it.each([
      ["ability", championAbilityClue, 2],
      ["splash", championSplashClue, 5],
    ])("unlocks the champion %s clue earlier", async (_, clue, guesses) => {
      redis.getGuessCount.mockResolvedValue(guesses - 1);
      await expect(getClue(clue, helped)).resolves.toBeNull();
      redis.getGuessCount.mockResolvedValue(guesses);
      await expect(getClue(clue, helped)).resolves.not.toBeNull();
      // The other half still waits.
      await expect(getClue(clue, { ...helped, id: 9 })).resolves.toBeNull();
    });

    it("keeps the other modes as they are", async () => {
      redis.getGuessCount.mockResolvedValue(splashAbilityClue.threshold - 1);
      await expect(getClue(splashAbilityClue, helped)).resolves.toBeNull();
    });
  });

  it("fails when the guess count cannot be read", async () => {
    redis.getGuessCount.mockRejectedValue(new Error("redis down"));

    await expect(getClue(championSplashClue, userFixture())).rejects.toThrow(
      "redis down",
    );
  });
});

describe("clue images", () => {
  it("crops the first non-default skin and caches it for 12 hours", async () => {
    await splashClueImage(subject);

    expect(mockedSharp.mock.calls[0]?.[0]).toMatch(/splash\/Ahri_3\.webp$/);
    expect(extract).toHaveBeenCalledWith({
      left: 5,
      top: 2,
      width: 10,
      height: 5,
    });
    expect(nodeCache.changeTTL).toHaveBeenCalledWith(
      "clue_skin_Ahri_3.webp",
      43200,
    );
  });

  it("falls back to the default skin", async () => {
    skins.findByChampionId.mockResolvedValue(skinsWithKeys("0"));

    await splashClueImage(subject);

    expect(mockedSharp.mock.calls[0]?.[0]).toMatch(/Ahri_0\.webp$/);
  });

  it("answers the cached image with its expiry", async () => {
    nodeCache.checkCache.mockReturnValue(true);
    nodeCache.getCache.mockReturnValue("cached");
    nodeCache.getTtl.mockReturnValue(123);

    await expect(abilityClueImage(subject)).resolves.toEqual({
      value: "cached",
      hit: true,
      expiresAt: 123,
    });
    expect(mockedSharp).not.toHaveBeenCalled();
  });

  it.each([
    ["Splash art not found", splashClueImage],
    ["Ability image not found", abilityClueImage],
  ])("reports %s and caches nothing", async (message, load) => {
    mockedSharp.mockImplementation(() => {
      throw new Error("unreadable");
    });

    await expect(load(subject)).rejects.toThrow(new NotFoundError(message));
    expect(nodeCache.saveCache).not.toHaveBeenCalled();
  });

  it("does not crop an image without dimensions", async () => {
    metadata.mockResolvedValue({});

    await expect(splashClueImage(subject)).rejects.toThrow(NotFoundError);
    expect(extract).not.toHaveBeenCalled();
    expect(nodeCache.saveCache).not.toHaveBeenCalled();
  });
});

describe("abilityOfDay", () => {
  const all = abilitiesWithKeys("P", "Q", "W", "E", "R");

  // 4 January 2026 is a Sunday.
  it.each([
    [4, "E"],
    [5, "Q"],
    [6, "W"],
    [7, "E"],
    [8, "R"],
    [9, "Q"],
    [10, "W"],
  ])("on January %i picks %s", (day, key) => {
    expect(abilityOfDay(all, new Date(2026, 0, day)).key).toBe(key);
  });

  it("falls back to the first ability", () => {
    expect(abilityOfDay(abilitiesWithKeys("P"), new Date(2026, 0, 5)).key).toBe(
      "P",
    );
  });
});
