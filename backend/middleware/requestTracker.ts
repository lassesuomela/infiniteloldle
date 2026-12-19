import type { NextFunction, Request, Response } from "express";
import redisCache from "../cache/cache";
import * as statsModel from "../models/statsModel";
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

    statsModel.getUsersAndPlayers((err, data) => {
      if (err) {
        logger.error({ err }, "Failed to query stats");
      } else {
        const payload = {
          date: new Date(),
          dau,
          requests,
          mostActiveUsers: [].join(", ").toString(),
          users: data[0]?.[0]?.["user_count"] ?? 0,
          players: data[1]?.[0]?.["player_count"] ?? 0,
        };

        statsModel.create(payload, async (saveErr, result) => {
          if (saveErr) {
            logger.error({ err: saveErr }, "Error saving stats to DB");
          } else {
            logger.info({ result }, "Stats saved to DB");
          }

          cache.deleteCache("/stats");
          // Reset counters in Redis
          await redisCache.delete(REQUESTS_KEY);
          await redisCache.delete(DAU_KEY);
        });
      }
    });
  } catch (err) {
    logger.error({ err }, "Failed to save stats");
  }
};

export { trackRequests, saveStats, trackDAU };
