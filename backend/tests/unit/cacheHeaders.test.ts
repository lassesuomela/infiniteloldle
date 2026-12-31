import { promises as fsp } from "fs";
import sharp from "sharp";
import request from "supertest";
import app from "../../app";
import redisCache from "../../cache/cache";
import * as ability from "../../models/v2/ability";
import * as champion from "../../models/v2/champion";
import * as item from "../../models/v2/item";
import * as oldItem from "../../models/v2/oldItem";
import * as skin from "../../models/v2/skin";
import * as stats from "../../models/v2/stats";
import * as userV2 from "../../models/v2/user";
import { championFixture, userFixture } from "../helpers/fixtures";

jest.mock("sharp");
jest.mock("../../models/v2/ability");
jest.mock("../../models/v2/champion");
jest.mock("../../models/v2/item");
jest.mock("../../models/v2/oldItem");
jest.mock("../../models/v2/skin");
jest.mock("../../models/v2/stats");
jest.mock("../../models/v2/user");

const AUTH = "Bearer header-token-value";

beforeAll(async () => {
  const skinRow = { id: 40, key: "1", champion: championFixture() };
  const abilityRow = { id: 5, key: "Q", champion: championFixture() };
  jest.mocked(userV2).findByToken.mockResolvedValue(userFixture());
  jest.mocked(userV2).findTopByScore.mockResolvedValue([]);
  jest.mocked(champion).findById.mockResolvedValue(championFixture());
  jest.mocked(champion).findAllNamesAndKeys.mockResolvedValue([]);
  jest.mocked(item).findAllNames.mockResolvedValue([]);
  jest
    .mocked(item)
    .findByItemId.mockResolvedValue({ id: 1, itemId: 3001, name: "Boots" });
  jest.mocked(oldItem).findAllNames.mockResolvedValue([]);
  jest.mocked(oldItem).findById.mockResolvedValue({
    id: 12,
    name: "Atma",
    old_item_key: "Atma",
  });
  jest.mocked(skin).findById.mockResolvedValue(skinRow as never);
  jest.mocked(skin).findByChampionId.mockResolvedValue([skinRow] as never);
  jest.mocked(ability).findById.mockResolvedValue(abilityRow as never);
  jest
    .mocked(ability)
    .findByChampionId.mockResolvedValue([abilityRow] as never);
  jest
    .mocked(stats)
    .findLatestActivity.mockResolvedValue([
      { id: 1, date: new Date(0), dau: 1, requests: 1 },
    ]);
  jest.mocked(stats).findLatestTotals.mockResolvedValue([]);
  jest.mocked(stats).findTopScores.mockResolvedValue([]);
  jest.mocked(stats).findTodaysTopScores.mockResolvedValue([]);
  jest.mocked(stats).findTopCountries.mockResolvedValue([]);
  jest.mocked(stats).findScoreDistribution.mockResolvedValue([]);
  jest.mocked(stats).countCatalog.mockResolvedValue({
    items: 0,
    champions: 0,
    oldItems: 0,
    skins: 0,
  });
  jest.spyOn(fsp, "readFile").mockResolvedValue(Buffer.from("img") as never);
  jest.mocked(sharp).mockReturnValue({
    metadata: async () => ({ width: 20, height: 10 }),
    extract: () => ({ toBuffer: async () => Buffer.from("crop") }),
    toBuffer: async () => Buffer.from("img"),
  } as never);

  const { id } = userFixture();
  await Promise.all(
    ["champion", "splash", "ability"].map((game) =>
      redisCache.set(`userId:${id}:${game}:guessCount`, 50, 60),
    ),
  );
});

// Routes that share a cache entry would turn the second one's miss into a hit,
// so each image kind is read through one route only.
describe("cache headers", () => {
  it.each([
    "/champions",
    "/items",
    "/oldItems",
    "/scoreboard",
    "/stats",
    "/user",
    "/splash",
    "/ability",
    "/item",
    "/oldItem",
    "/clue/champion/splash",
    "/clue/champion/ability",
  ])("GET %s marks a miss, then a hit with its expiry", async (route) => {
    const get = () =>
      request(app).get(`/api${route}`).set("Authorization", AUTH);

    const first = await get();
    const second = await get();

    expect(first.body.status).toBe("success");
    expect(first.headers["x-cache"]).toBe("MISS");
    expect(first.headers["x-cache-remaining"]).toBeUndefined();
    expect(second.headers["x-cache"]).toBe("HIT");
    expect(
      Date.parse(second.headers["x-cache-remaining"] ?? ""),
    ).toBeGreaterThan(Date.now());
  });
});
