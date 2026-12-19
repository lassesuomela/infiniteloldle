import redisCache from "../../cache/cache";
import { createLogger, logger } from "../../configs/logger";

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

  it("delete logs a Redis failure at error with the key", async () => {
    jest.spyOn(redisCache.redis, "del").mockRejectedValueOnce(err as never);

    await expect(redisCache.delete("k8")).resolves.toBeUndefined();

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err, key: "k8" }),
      expect.any(String),
    );
    expectNoConsole();
  });

  it("flush logs a Redis failure at error without a key", async () => {
    jest
      .spyOn(redisCache.redis, "flushall")
      .mockRejectedValueOnce(err as never);

    await expect(redisCache.flush()).resolves.toBeUndefined();

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err }),
      expect.any(String),
    );
    expect(errorSpy.mock.calls[0]?.[0]).not.toHaveProperty("key");
    expectNoConsole();
  });

  it("sadd logs a Redis failure at error with the key and returns false", async () => {
    jest.spyOn(redisCache.redis, "sadd").mockRejectedValueOnce(err as never);

    await expect(redisCache.sadd("k9", "member")).resolves.toBe(false);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err, key: "k9" }),
      expect.any(String),
    );
    expectNoConsole();
  });

  it("does not write the sadd member of an aborted ioredis command to the log", async () => {
    const lines: string[] = [];
    const sink = createLogger(
      { LOG_LEVEL: "error" },
      { write: (line: string) => lines.push(line) },
    );
    errorSpy.mockImplementation((obj: object, msg: string) =>
      sink.error(obj, msg),
    );
    const aborted = Object.assign(
      new Error("Command aborted due to connection close"),
      { command: { name: "sadd", args: ["stats:tokens", "secret-dau-token"] } },
    );
    jest
      .spyOn(redisCache.redis, "sadd")
      .mockRejectedValueOnce(aborted as never);

    await expect(
      redisCache.sadd("stats:tokens", "secret-dau-token"),
    ).resolves.toBe(false);

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("Command aborted due to connection close");
    expect(lines[0]).not.toContain("secret-dau-token");
    expectNoConsole();
  });

  it("does not log when a Redis call succeeds", async () => {
    await redisCache.set("k3", "v");

    await expect(redisCache.get("k3")).resolves.toBe("v");

    expect(errorSpy).not.toHaveBeenCalled();
    expectNoConsole();
  });

  it("logs Redis connect and ready at info", () => {
    infoSpy.mockClear();
    redisCache.redis.emit("connect");
    expect(infoSpy).toHaveBeenCalledTimes(1);
    expect(infoSpy).toHaveBeenLastCalledWith(expect.any(String));

    redisCache.redis.emit("ready");
    expect(infoSpy).toHaveBeenCalledTimes(2);
    expect(infoSpy).toHaveBeenLastCalledWith(expect.any(String));

    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
    expectNoConsole();
  });

  it("logs Redis connection events at matching levels", () => {
    const connErr = new Error("conn");
    infoSpy.mockClear();

    redisCache.redis.emit("reconnecting");
    expect(infoSpy).toHaveBeenCalledTimes(1);
    expect(infoSpy).toHaveBeenLastCalledWith(expect.any(String));
    expect(warnSpy).not.toHaveBeenCalled();

    redisCache.redis.emit("end");
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenLastCalledWith(expect.any(String));
    expect(infoSpy).toHaveBeenCalledTimes(1);

    redisCache.redis.emit("error", connErr);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err: connErr }),
      expect.any(String),
    );
    expect(infoSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expectNoConsole();
  });
});
