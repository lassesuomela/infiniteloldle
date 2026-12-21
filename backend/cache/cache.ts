import Redis from "ioredis";
import { logger } from "../configs/logger";

class Cache {
  redis: Redis;
  constructor() {
    this.redis = new Redis({
      host: process.env["REDIS_HOST"] || "localhost",
      port: parseInt(process.env["REDIS_PORT"] ?? "", 10) || 6379,
      connectTimeout: 500,
    });

    this.redis.on("connect", () => {
      logger.info("Redis connection established");
    });

    this.redis.on("ready", () => {
      logger.info("Redis connection is ready to use");
    });

    this.redis.on("error", (err: Error) => {
      logger.error({ err }, "Redis connection error");
    });

    this.redis.on("end", () => {
      logger.warn("Redis connection closed");
    });

    this.redis.on("reconnecting", () => {
      logger.info("Redis reconnecting");
    });
  }

  async set(key: string, value: unknown, ttlInSeconds = 3600): Promise<void> {
    try {
      const stringValue =
        typeof value === "string" ? value : JSON.stringify(value);
      await this.redis.set(key, stringValue, "EX", ttlInSeconds);
    } catch (err) {
      logger.error({ err, key }, "Redis SET error");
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
      logger.error({ err, key }, "Redis GET error");
      return null;
    }
  }

  // `get` and `set` log and swallow failures. These two reject instead, for a
  // caller that would otherwise overwrite data it only failed to read.
  async getOrThrow(key: string): Promise<unknown> {
    const value = await this.redis.get(key);
    if (value === null) return null;
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }

  async setOrThrow(
    key: string,
    value: unknown,
    ttlInSeconds: number,
  ): Promise<void> {
    await this.redis.set(key, JSON.stringify(value), "EX", ttlInSeconds);
  }

  async delete(key: string): Promise<void> {
    try {
      await this.redis.del(key);
    } catch (err) {
      logger.error({ err, key }, "Redis DEL error");
    }
  }

  async has(key: string): Promise<boolean> {
    try {
      const exists = await this.redis.exists(key);
      return exists === 1;
    } catch (err) {
      logger.error({ err, key }, "Redis EXISTS error");
      return false;
    }
  }

  async flush(): Promise<void> {
    try {
      await this.redis.flushall();
    } catch (err) {
      logger.error({ err }, "Redis FLUSHALL error");
    }
  }

  async updateTTL(key: string, ttlInSeconds: number): Promise<boolean> {
    try {
      const updated = await this.redis.expire(key, ttlInSeconds);
      return updated === 1;
    } catch (err) {
      logger.error({ err, key }, "Redis EXPIRE error");
      return false;
    }
  }

  async sadd(key: string, member: string | number): Promise<number | false> {
    try {
      return await this.redis.sadd(key, member);
    } catch (err) {
      logger.error({ err, key }, "Redis SADD error");
      return false;
    }
  }

  async srem(key: string, member: string | number): Promise<void> {
    try {
      await this.redis.srem(key, member);
    } catch (err) {
      logger.error({ err, key }, "Redis SREM error");
    }
  }

  async smembers(key: string): Promise<string[]> {
    try {
      return await this.redis.smembers(key);
    } catch (err) {
      logger.error({ err, key }, "Redis SMEMBERS error");
      return [];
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
      logger.error({ err, key }, "Redis INCR error");
      return null;
    }
  }

  async getGuessCount(key: string): Promise<number> {
    try {
      const value = await this.redis.get(key);
      return value ? parseInt(value, 10) : 0;
    } catch (err) {
      logger.error({ err, key }, "Redis GET error");
      return 0;
    }
  }

  quit(): void {
    void this.redis.quit();
  }
}

export default new Cache();
