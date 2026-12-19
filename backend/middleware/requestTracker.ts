import type { NextFunction, Request, Response } from "express";
import redisCache from "../cache/cache";
import * as statsRepo from "../models/v2/stats";
import * as userV2 from "../models/v2/user";
import * as cache from "./cache";
import { logger } from "../configs/logger";

const REQUESTS_KEY = "stats:requests";
const DAU_KEY = "stats:dau";
const TOKENS_KEY = "stats:tokens";

const trackRequests = async (
  _req: Request,
  _res: Response,
  next: NextFunction,
) => {
  if (process.env["NODE_ENV"] === "test") {
    next();
    return;
  }
  try {
    let requests = await redisCache.get(REQUESTS_KEY);
    if (!requests) requests = 0;
    await redisCache.set(
      REQUESTS_KEY,
      parseInt(String(requests), 10) + 1,
      24 * 3600,
    );
  } catch (e) {
    logger.error({ err: e }, "Error incrementing requests");
  }
  next();
};

const trackDAU = async (req: Request, _res: Response, next: NextFunction) => {
  if (process.env["NODE_ENV"] === "test") {
    next();
    return;
  }
  if (!req.token) return next();

  const token = req.token.substring(0, 40);
  try {
    const added = await redisCache.sadd(TOKENS_KEY, token);
    if (added === 1) {
      let dau = await redisCache.get(DAU_KEY);
      if (!dau) dau = 0;
      await redisCache.set(DAU_KEY, parseInt(String(dau), 10) + 1, 24 * 3600);
    }
    await redisCache.updateTTL(TOKENS_KEY, 24 * 3600);
  } catch (e) {
    logger.error({ err: e }, "Error tracking DAU token");
  }
  next();
};

// Save stats to DB and reset Redis counters
const saveStats = async () => {
  if (process.env["NODE_ENV"] === "test") {
    logger.debug("Skipping stats saving in test environment");
    return;
  }
  logger.info("Saving stats to DB");

  try {
    const requests =
      parseInt(String(await redisCache.get(REQUESTS_KEY)), 10) || 0;
    const dau = parseInt(String(await redisCache.get(DAU_KEY)), 10) || 0;

    // Clear tokens Redis set (unique users)
    await redisCache.delete(TOKENS_KEY);

    const [users, players] = await Promise.all([
      userV2.count(),
      userV2.countPlayers(),
    ]);
    try {
      const saved = await statsRepo.create({
        date: new Date(),
        dau,
        requests,
        mostActiveUsers: "",
        users,
        players,
      });
      logger.info({ id: saved.id }, "Stats saved to DB");
    } catch (err) {
      logger.error({ err }, "Error saving stats to DB");
    }

    cache.deleteCache("/stats");
    // Reset counters in Redis
    await redisCache.delete(REQUESTS_KEY);
    await redisCache.delete(DAU_KEY);
  } catch (err) {
    logger.error({ err }, "Failed to save stats");
  }
};

export { trackRequests, saveStats, trackDAU };
