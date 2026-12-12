import redisCache from "../../cache/cache";
import * as statsModel from "../../models/statsModel";
import { saveStats } from "../../middleware/requestTracker";

jest.mock("../../models/statsModel");
jest.mock("../../cache/cache");
jest.mock("../../middleware/cache");

const mockedRedis = jest.mocked(redisCache);
const mockedStats = jest.mocked(statsModel);

describe("saveStats", () => {
  const originalEnv = process.env["NODE_ENV"];
  let logSpy: jest.SpyInstance;

  beforeEach(() => {
    process.env["NODE_ENV"] = "production";
    logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
    mockedRedis.get.mockImplementation(async (key: string) =>
      key === "stats:requests" ? "7" : key === "stats:dau" ? "3" : null,
    );
    mockedRedis.delete.mockResolvedValue(undefined as never);
  });

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env["NODE_ENV"];
    } else {
      process.env["NODE_ENV"] = originalEnv;
    }
    logSpy.mockRestore();
    jest.resetAllMocks();
  });

  const feed = (data: unknown) => {
    mockedStats.getUsersAndPlayers.mockImplementation(((
      cb: (err: Error | null, data: unknown) => void,
    ) => cb(null, data)) as never);
  };

  it("writes user and player counts with redis counters", async () => {
    feed([[{ user_count: 12 }], [{ player_count: 5 }]]);

    await saveStats();

    expect(mockedStats.create).toHaveBeenCalledTimes(1);
    expect(mockedStats.create.mock.calls[0]?.[0]).toMatchObject({
      users: 12,
      players: 5,
      requests: 7,
      dau: 3,
    });
  });

  it("defaults missing count rows to 0", async () => {
    feed([[], []]);

    await saveStats();

    expect(mockedStats.create).toHaveBeenCalledTimes(1);
    expect(mockedStats.create.mock.calls[0]?.[0]).toMatchObject({
      users: 0,
      players: 0,
    });
  });
});
