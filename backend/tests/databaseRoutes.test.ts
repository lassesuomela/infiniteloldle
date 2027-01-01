// Pins what the database-backed routes answer, against a real database.
import request from "supertest";
import app from "../app";
import * as userV2 from "../models/v2/user";
import { prisma } from "../models/v2/prismaClient";
import * as images from "../services/images";
import { defined } from "./helpers/defined";

const NO_USER = "Bearer nobody-has-this-token";

const createPlayer = async (nickname: string, country = "FI") => {
  const res = await request(app)
    .post("/api/user")
    .set("cf-ipcountry", country)
    .send({ nickname });
  const token: string = res.body.token;
  const row = defined(await userV2.findByToken(token));
  return { token, row, auth: `Bearer ${token}` };
};

describe("database-backed routes", () => {
  let top: Awaited<ReturnType<typeof createPlayer>>;
  let fresh: Awaited<ReturnType<typeof createPlayer>>;
  const statisticsIds: number[] = [];
  const day = (n: number) => new Date(Date.UTC(2026, 0, n, 12, 0, 0));

  beforeAll(async () => {
    top = await createPlayer("PinTop");
    fresh = await createPlayer("PinFresh", "SE");
    await userV2.updateById(top.row.id, { score: 2_000_000, prestige: 4 });

    for (const [index, [users, players, dau]] of [
      [100, 50, 7],
      [130, 55, 9],
      [135, 65, 11],
    ].entries()) {
      const row = await prisma.statistics.create({
        data: {
          date: day(index + 1),
          users: defined(users),
          players: defined(players),
          dau: defined(dau),
          requests: 1,
          mostActiveUsers: "",
        },
      });
      statisticsIds.push(row.id);
    }
  });

  afterAll(async () => {
    await prisma.statistics.deleteMany({
      where: { id: { in: statisticsIds } },
    });
    await prisma.users.deleteMany({
      where: { id: { in: [top.row.id, fresh.row.id] } },
    });
  });

  it("creates a player with a target for every mode", () => {
    expect(fresh.token).toHaveLength(64);
    expect(fresh.row).toMatchObject({
      nickname: "PinFresh",
      country: "SE",
      score: 0,
      prestige: 0,
      timestamp: new Date().toLocaleDateString("en"),
    });
    expect(fresh.row.currentChampion).toEqual(expect.any(Number));
    expect(fresh.row.currentItemId).toEqual(expect.any(Number));
    expect(fresh.row.currentOldItemId).toEqual(expect.any(Number));
    expect(fresh.row.currentSplashSkinId).toEqual(expect.any(Number));
    expect(fresh.row.currentAbilityId).toEqual(expect.any(Number));
  });

  it("answers the player with a rank, or n/a without a score", async () => {
    const ranked = await request(app)
      .get("/api/user")
      .set("Authorization", top.auth);
    expect(ranked.body).toEqual({
      status: "success",
      message: "Token is valid",
      player: {
        nickname: "PinTop",
        timestamp: top.row.timestamp,
        prestige: 4,
        score: 2_000_000,
        country: "FI",
        user_rank: 1,
        newPlayerHelp: null,
      },
    });

    const unranked = await request(app)
      .get("/api/user")
      .set("Authorization", fresh.auth);
    expect(unranked.body.player.user_rank).toBe("n/a");
  });

  it("answers the picture of the player's current item", async () => {
    // CI has no game images.
    const read = jest
      .spyOn(images, "readBase64")
      .mockResolvedValue("cGljdHVyZQ==");

    const res = await request(app)
      .get("/api/item")
      .set("Authorization", fresh.auth);

    expect(res.body).toEqual({ status: "success", result: "cGljdHVyZQ==" });
    expect(read.mock.calls).toEqual([
      ["items", `${fresh.row.currentItemId}.webp`],
    ]);
    read.mockRestore();
  });

  it("keeps the responses for a token nobody has", async () => {
    const as = (method: "get" | "put" | "delete", route: string) =>
      request(app)[method](`/api${route}`).set("Authorization", NO_USER);
    const noUser = {
      status: "error",
      message: "No user was found with that token",
    };
    const noItem = {
      status: "error",
      message: "Item was not found for that token",
    };

    const player = await as("get", "/user");
    expect(player.status).toBe(500);
    expect(player.body).toEqual({
      status: "error",
      message: "Error on fetching user",
    });
    expect((await as("get", "/item")).body).toEqual(noItem);
    expect((await as("get", "/oldItem")).body).toEqual(noItem);
    expect((await as("put", "/user/country")).body).toEqual(noUser);
    expect(
      (await as("put", "/user/nickname").send({ nickname: "x" })).body,
    ).toEqual(noUser);
    expect((await as("delete", "/user")).body).toEqual(noUser);
  });

  it("updates nickname and country", async () => {
    const nickname = await request(app)
      .put("/api/user/nickname")
      .set("Authorization", fresh.auth)
      .send({ nickname: "PinRenamed" });
    const country = await request(app)
      .put("/api/user/country")
      .set("Authorization", fresh.auth)
      .set("cf-ipcountry", "NO");

    expect(nickname.body).toEqual({
      status: "success",
      message: "Nickname updated",
    });
    expect(country.body).toEqual({
      status: "success",
      message: "Country updated",
    });
    const sameCountry = await request(app)
      .put("/api/user/country")
      .set("Authorization", fresh.auth)
      .set("cf-ipcountry", "NO");
    expect(sameCountry.body).toEqual(country.body);
    expect(await userV2.findById(fresh.row.id)).toMatchObject({
      nickname: "PinRenamed",
      country: "NO",
    });
  });

  it("lists champion, item and old item names", async () => {
    const champions = await request(app).get("/api/champions");
    const items = await request(app).get("/api/items");
    const oldItems = await request(app).get("/api/oldItems");

    const championRows = await prisma.$queryRaw<
      { name: string; championKey: string }[]
    >`SELECT name, championKey FROM champions`;
    expect(champions.body.champions).toEqual(
      championRows.map((row) => ({
        value: row.name,
        image: row.championKey,
      })),
    );
    const itemRows = await prisma.$queryRaw<
      { name: string }[]
    >`SELECT name FROM items`;
    expect(items.body.items).toEqual(
      itemRows.map((row) => ({ value: row.name })),
    );
    const oldItemRows = await prisma.$queryRaw<
      { name: string }[]
    >`SELECT name FROM old_items`;
    expect(oldItems.body.items).toEqual(
      oldItemRows.map((row) => ({ value: row.name })),
    );
  });

  it("orders the scoreboard by score", async () => {
    const res = await request(app).get("/api/scoreboard");

    expect(res.body.scores[0]).toEqual({
      nickname: "PinTop",
      timestamp: top.row.timestamp,
      score: 2_000_000,
      prestige: 4,
      country: "FI",
    });
    expect(res.body.scores.length).toBeLessThanOrEqual(10);
    expect(res.body.registered_count).toBeGreaterThanOrEqual(2);
    expect(res.body.player_count).toBeGreaterThanOrEqual(1);
    expect(res.body.registered_count).toBeGreaterThan(res.body.player_count);
  });

  it("computes the statistics", async () => {
    const res = await request(app).get("/api/stats");
    const { body } = res;

    expect(body.status).toBe("success");
    expect(body.stats[0]).toEqual({
      id: statisticsIds[2],
      date: day(3).toISOString(),
      dau: 11,
      requests: 1,
    });
    expect(body.dau).toBe(11);
    expect(body.mau).toBe(
      body.stats.reduce(
        (sum: number, row: { dau: number }) => sum + row.dau,
        0,
      ),
    );
    expect(body.user_data.slice(-2)).toEqual([
      { users: 30, players: 5, date: day(2).toISOString() },
      { users: 5, players: 10, date: day(3).toISOString() },
    ]);
    expect(body.player_stats.at(-1)).toEqual({
      nickname: "PinTop",
      score: 2_000_000,
    });
    expect(body.todays_players.at(-1)).toEqual({
      nickname: "PinTop",
      score: 2_000_000,
    });
    expect(body.todays_player_count).toBeGreaterThanOrEqual(2);
    expect(body.yesterdays_player_count).toEqual(expect.any(Number));
    expect(body.top_countries).toEqual(
      expect.arrayContaining([{ Country: "FI", Players: expect.any(Number) }]),
    );
    expect(
      body.score_count_graph.map(
        (row: { score_range: string }) => row.score_range,
      ),
    ).not.toContain("0");
    expect(body.score_count_graph.at(-1)).toEqual({
      score_range: ">250",
      Players: expect.any(Number),
    });
    expect(body.register_count).toBeGreaterThanOrEqual(2);
    expect(body.player_count).toBeGreaterThanOrEqual(1);
    expect(body.champion_count).toBe(await prisma.champions.count());
    expect(body.item_count).toBe(await prisma.items.count());
    expect(body.old_item_count).toBe(await prisma.old_items.count());
    expect(body.global_skin_count).toBe(await prisma.skins.count());
  });

  it("deletes the player", async () => {
    const res = await request(app)
      .delete("/api/user")
      .set("Authorization", fresh.auth);

    expect(res.body).toEqual({
      status: "success",
      message: "Account deleted",
    });
    expect(await userV2.findById(fresh.row.id)).toBeNull();
  });
});
