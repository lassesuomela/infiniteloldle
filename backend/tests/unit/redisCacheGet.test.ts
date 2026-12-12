import redisCache from "../../cache/cache";

describe("redisCache.get", () => {
  it("returns null for a missing key", async () => {
    expect(await redisCache.get("redisCacheGet:missing")).toBeNull();
  });

  it("returns the parsed number for a stored JSON number", async () => {
    const key = "redisCacheGet:number";
    await redisCache.set(key, 5);
    expect(await redisCache.get(key)).toBe(5);
  });

  it("returns the raw string when the stored value is not valid JSON", async () => {
    const key = "redisCacheGet:raw";
    await redisCache.set(key, "not-json{");
    expect(await redisCache.get(key)).toBe("not-json{");
  });
});
