import * as stats from "../../../models/v2/stats";
import * as userV2 from "../../../models/v2/user";
import { getScoreboard } from "../../../services/scoreboard";
import { getStats } from "../../../services/stats/stats";
import { userDeltas } from "../../../services/stats/userDeltas";

jest.mock("../../../middleware/cache");
jest.mock("../../../models/v2/stats");
jest.mock("../../../models/v2/user");

const repo = jest.mocked(stats);
const users = jest.mocked(userV2);
const day = (n: number) => new Date(Date.UTC(2026, 0, n));

beforeEach(() => {
  jest.resetAllMocks();
  users.count.mockResolvedValue(10);
  users.countPlayers.mockResolvedValue(4);
  repo.findLatestActivity.mockResolvedValue([
    { id: 2, date: day(2), dau: 5, requests: 1 },
    { id: 1, date: day(1), dau: 3, requests: 1 },
  ]);
  repo.findLatestTotals.mockResolvedValue([]);
  repo.countCatalog.mockResolvedValue({
    items: 1,
    champions: 2,
    oldItems: 3,
    skins: 4,
  });
  repo.findTopScores.mockResolvedValue([
    { nickname: "a", score: 2 },
    { nickname: "b", score: 1 },
  ]);
  repo.findTodaysTopScores.mockResolvedValue([]);
  repo.findTopCountries.mockResolvedValue([
    { Country: null, Players: 9 },
    { Country: "FI", Players: 1 },
  ]);
  repo.countSignups.mockImplementation(async (daysAgo) => daysAgo + 1);
  repo.findScoreDistribution.mockResolvedValue([
    { score_range: "0", Players: 6 },
    { score_range: "1-5", Players: 4 },
  ]);
});

describe("userDeltas", () => {
  it("answers the daily growth, oldest first", () => {
    expect(
      userDeltas([
        { users: 135, players: 65, date: day(3) },
        { users: 130, players: 55, date: day(2) },
        { users: 100, players: 50, date: day(1) },
      ]),
    ).toEqual([
      { users: 30, players: 5, date: day(2) },
      { users: 5, players: 10, date: day(3) },
    ]);
  });

  it.each([[[]], [[{ users: 1, players: 1, date: day(1) }]]])(
    "answers nothing for fewer than two days",
    (totals) => {
      expect(userDeltas(totals)).toEqual([]);
    },
  );
});

describe("getStats", () => {
  it("combines the figures", async () => {
    const { value } = await getStats();

    expect(value).toMatchObject({
      dau: 5,
      mau: 8,
      register_count: 10,
      player_count: 4,
      todays_player_count: 1,
      yesterdays_player_count: 2,
      top_countries: [{ Country: "FI", Players: 1 }],
      score_count_graph: [{ score_range: "1-5", Players: 4 }],
      player_stats: [
        { nickname: "b", score: 1 },
        { nickname: "a", score: 2 },
      ],
      item_count: 1,
      champion_count: 2,
      old_item_count: 3,
      global_skin_count: 4,
    });
  });

  it("fails without any statistics", async () => {
    repo.findLatestActivity.mockResolvedValue([]);

    await expect(getStats()).rejects.toThrow("No statistics data found");
  });
});

describe("getScoreboard", () => {
  it("answers the top ten with the counts", async () => {
    users.findTopByScore.mockResolvedValue([]);

    expect((await getScoreboard()).value).toEqual({
      scores: [],
      registered_count: 10,
      player_count: 4,
    });
    expect(users.findTopByScore).toHaveBeenCalledWith(10);
  });
});
