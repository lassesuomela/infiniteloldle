import Redis from "ioredis";

class Cache {
  redis: Redis;
  constructor() {
    this.redis = new Redis({
      host: process.env["REDIS_HOST"] || "localhost",
      port: parseInt(process.env["REDIS_PORT"] ?? "", 10) || 6379,
      connectTimeout: 500,
    });

    this.redis.on("connect", () => {
      console.log("✅ Redis connection established");
    });

    this.redis.on("ready", () => {
      console.log("🔄 Redis connection is ready to use");
    });

    this.redis.on("error", (err: Error) => {
      console.error("❌ Redis connection error:", err);
    });

    this.redis.on("end", () => {
      console.warn("⚠️ Redis connection closed");
    });

    this.redis.on("reconnecting", () => {
      console.log("🔁 Redis reconnecting...");
    });
  }

  async set(key: string, value: unknown, ttlInSeconds = 3600): Promise<void> {
    try {
      const stringValue =
        typeof value === "string" ? value : JSON.stringify(value);
      await this.redis.set(key, stringValue, "EX", ttlInSeconds);
    } catch (err) {
      console.error(`Redis SET error for key "${key}":`, err);
    }
  }

  async get(key: string): Promise<unknown> {
    try {
      const value = await this.redis.get(key);
      if (value === null) return null;
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    } catch (err) {
      console.error(`Redis GET error for key "${key}":`, err);
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    try {
      await this.redis.del(key);
    } catch (err) {
      console.error(`Redis DEL error for key "${key}":`, err);
    }
  }

  async has(key: string): Promise<boolean> {
    try {
      const exists = await this.redis.exists(key);
      return exists === 1;
    } catch (err) {
      console.error(`Redis EXISTS error for key "${key}":`, err);
      return false;
    }
  }

  async flush(): Promise<void> {
    try {
      await this.redis.flushall();
    } catch (err) {
      console.error("Redis FLUSHALL error:", err);
    }
  }

  async updateTTL(key: string, ttlInSeconds: number): Promise<boolean> {
    try {
      const updated = await this.redis.expire(key, ttlInSeconds);
      return updated === 1;
    } catch (err) {
      console.error(`Redis EXPIRE error for key "${key}":`, err);
      return false;
    }
  }

  async sadd(key: string, member: string | number): Promise<number | false> {
    try {
      return await this.redis.sadd(key, member);
    } catch (err) {
      console.error(`Redis SADD error for key "${key}":`, err);
      return false;
    }
  }

  async increment(
    key: string,
    ttlInSeconds: number | null = null,
  ): Promise<number | null> {
    try {
      const value = await this.redis.incr(key);
      if (ttlInSeconds) {
        await this.redis.expire(key, ttlInSeconds);
      }
      return value;
    } catch (err) {
      console.error(`Redis INCR error for key "${key}":`, err);
      return null;
    }
  }

  async getGuessCount(key: string): Promise<number> {
    try {
      const value = await this.redis.get(key);
      return value ? parseInt(value, 10) : 0;
    } catch (err) {
      console.error(`Redis GET error for key "${key}":`, err);
      return 0;
    }
  }

  quit(): void {
    this.redis.quit();
  }
}

export default new Cache();
