import redisCache from "../../cache/cache";
import type { NextFunction, Request, Response } from "express";
import * as statsModel from "../../models/statsModel";
import { logger } from "../../configs/logger";
import {
  saveStats,
  trackDAU,
  trackRequests,
} from "../../middleware/requestTracker";

jest.mock("../../models/statsModel");
jest.mock("../../cache/cache");
jest.mock("../../middleware/cache");

const mockedRedis = jest.mocked(redisCache);
const mockedStats = jest.mocked(statsModel);

describe("saveStats", () => {
  const originalEnv = process.env["NODE_ENV"];
  let logSpy: jest.SpyInstance;
  let infoSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;
  let debugSpy: jest.SpyInstance;

  beforeEach(() => {
    process.env["NODE_ENV"] = "production";
    logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
    infoSpy = jest.spyOn(logger, "info").mockImplementation(() => undefined);
    errorSpy = jest.spyOn(logger, "error").mockImplementation(() => undefined);
    debugSpy = jest.spyOn(logger, "debug").mockImplementation(() => undefined);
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
    infoSpy.mockRestore();
    errorSpy.mockRestore();
    debugSpy.mockRestore();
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

  const feedFail = (err: Error) => {
    mockedStats.getUsersAndPlayers.mockImplementation(((
      cb: (err: Error | null, data: unknown) => void,
    ) => cb(err, undefined)) as never);
  };

  it("saveStats logs its progress at info instead of console", async () => {
    feed([[{ user_count: 12 }], [{ player_count: 5 }]]);
    const result = { affectedRows: 1 };
    mockedStats.create.mockImplementation(((
      _payload: unknown,
      cb: (err: Error | null, result: unknown) => void,
    ) => cb(null, result)) as never);

    await saveStats();

    expect(infoSpy).toHaveBeenCalledTimes(2);
    expect(infoSpy).toHaveBeenNthCalledWith(1, "Saving stats to DB");
    expect(infoSpy).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ result }),
      "Stats saved to DB",
    );
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("saveStats logs a stats query failure at error", async () => {
    const err = new Error("query failed");
    feedFail(err);

    await saveStats();

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err }),
      expect.any(String),
    );
    expect(mockedStats.create).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("saveStats logs a failed stats insert at error", async () => {
    const err = new Error("insert failed");
    feed([[{ user_count: 1 }], [{ player_count: 1 }]]);
    mockedStats.create.mockImplementation(((
      _payload: unknown,
      cb: (err: Error | null, result: unknown) => void,
    ) => cb(err, undefined)) as never);

    await saveStats();

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err }),
      expect.any(String),
    );
    expect(infoSpy).not.toHaveBeenCalledWith(
      expect.anything(),
      "Stats saved to DB",
    );
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("saveStats logs a Redis failure before the stats query at error", async () => {
    const err = new Error("redis get failed");
    mockedRedis.get.mockRejectedValueOnce(err);
    const consoleErr = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    await expect(saveStats()).resolves.toBeUndefined();

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err }),
      expect.any(String),
    );
    expect(mockedStats.getUsersAndPlayers).not.toHaveBeenCalled();
    expect(infoSpy).toHaveBeenCalledTimes(1);
    expect(infoSpy).toHaveBeenCalledWith("Saving stats to DB");
    expect(logSpy).not.toHaveBeenCalled();
    expect(consoleErr).not.toHaveBeenCalled();
    consoleErr.mockRestore();
  });

  it("saveStats only logs at debug under NODE_ENV test", async () => {
    process.env["NODE_ENV"] = "test";

    await saveStats();

    expect(debugSpy).toHaveBeenCalledTimes(1);
    expect(mockedStats.getUsersAndPlayers).not.toHaveBeenCalled();
    expect(mockedRedis.get).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("trackRequests logs a Redis failure at error and still calls next", async () => {
    const err = new Error("redis get failed");
    mockedRedis.get.mockRejectedValue(err);
    const next = jest.fn();
    const consoleErr = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    await trackRequests({} as Request, {} as Response, next as NextFunction);

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err }),
      expect.any(String),
    );
    expect(next).toHaveBeenCalledTimes(1);
    expect(consoleErr).not.toHaveBeenCalled();
    consoleErr.mockRestore();
  });

  it("trackDAU logs a Redis failure at error and still calls next", async () => {
    const err = new Error("redis sadd failed");
    mockedRedis.sadd.mockRejectedValue(err);
    const next = jest.fn();
    const consoleErr = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const req = { token: "secret-dau-token" } as Request;

    await trackDAU(req, {} as Response, next as NextFunction);

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err }),
      expect.any(String),
    );
    expect(next).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(
      "secret-dau-token",
    );
    expect(consoleErr).not.toHaveBeenCalled();
    consoleErr.mockRestore();
  });
});
