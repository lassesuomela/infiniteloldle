import redisCache from "../../cache/cache";
import { logger } from "../../configs/logger";

describe("redis cache logging", () => {
  const err = new Error("redis down");
  let errorSpy: jest.SpyInstance;
  let infoSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;
  let consoleSpies: jest.SpyInstance[];

  beforeEach(() => {
    errorSpy = jest.spyOn(logger, "error").mockImplementation(() => undefined);
    infoSpy = jest.spyOn(logger, "info").mockImplementation(() => undefined);
    warnSpy = jest.spyOn(logger, "warn").mockImplementation(() => undefined);
    consoleSpies = (["error", "log", "warn"] as const).map((m) =>
      jest.spyOn(console, m).mockImplementation(() => undefined),
    );
  });

  afterEach(() => {
    errorSpy.mockRestore();
    infoSpy.mockRestore();
    warnSpy.mockRestore();
    consoleSpies.forEach((s) => s.mockRestore());
    jest.restoreAllMocks();
  });

  const expectNoConsole = () => {
    consoleSpies.forEach((s) => expect(s).not.toHaveBeenCalled());
  };

  it("get logs a Redis failure at error with the key and returns null", async () => {
    jest.spyOn(redisCache.redis, "get").mockRejectedValueOnce(err as never);

    await expect(redisCache.get("k1")).resolves.toBeNull();

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err, key: "k1" }),
      expect.any(String),
    );
    expectNoConsole();
  });

  it("set logs a Redis failure at error with the key", async () => {
    jest.spyOn(redisCache.redis, "set").mockRejectedValueOnce(err as never);

    await expect(redisCache.set("k2", 1)).resolves.toBeUndefined();

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err, key: "k2" }),
      expect.any(String),
    );
    expectNoConsole();
  });

  it("increment logs a Redis failure and returns null", async () => {
    jest.spyOn(redisCache.redis, "incr").mockRejectedValueOnce(err as never);

    await expect(redisCache.increment("k4")).resolves.toBeNull();

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err, key: "k4" }),
      expect.any(String),
    );
    expectNoConsole();
  });

  it("getGuessCount logs a Redis failure and returns 0", async () => {
    jest.spyOn(redisCache.redis, "get").mockRejectedValueOnce(err as never);

    await expect(redisCache.getGuessCount("k5")).resolves.toBe(0);

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err, key: "k5" }),
      expect.any(String),
    );
    expectNoConsole();
  });

  it("has and updateTTL log a Redis failure and return false", async () => {
    jest.spyOn(redisCache.redis, "exists").mockRejectedValueOnce(err as never);
    jest.spyOn(redisCache.redis, "expire").mockRejectedValueOnce(err as never);

    await expect(redisCache.has("k6")).resolves.toBe(false);
    await expect(redisCache.updateTTL("k7", 10)).resolves.toBe(false);

    expect(errorSpy).toHaveBeenCalledTimes(2);
    expect(errorSpy).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ err, key: "k6" }),
      expect.any(String),
    );
    expect(errorSpy).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ err, key: "k7" }),
      expect.any(String),
    );
    expectNoConsole();
  });

  it("does not log when a Redis call succeeds", async () => {
    await redisCache.set("k3", "v");

    await expect(redisCache.get("k3")).resolves.toBe("v");

    expect(errorSpy).not.toHaveBeenCalled();
    expectNoConsole();
  });

  it("logs Redis connection events at matching levels", () => {
    const connErr = new Error("conn");

    redisCache.redis.emit("reconnecting");
    expect(infoSpy).toHaveBeenCalled();

    redisCache.redis.emit("end");
    expect(warnSpy).toHaveBeenCalled();

    redisCache.redis.emit("error", connErr);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err: connErr }),
      expect.any(String),
    );
    expectNoConsole();
  });
});
