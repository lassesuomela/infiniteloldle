import type { Request, Response } from "express";
import type { RowDataPacket } from "mysql2";
import * as scoreboard from "../models/scoreboardModel";
import * as cache from "../middleware/cache";

type TopAllTimeBody =
  | {
      status: "error";
      error: string;
      scores: RowDataPacket[];
    }
  | {
      status: "success";
      scores: RowDataPacket[] | undefined;
      registered_count: unknown;
      player_count: unknown;
    };

const TopAllTime = (
  req: Request,
  res: Response<TopAllTimeBody>,
): Response | void => {
  const key = req.path;
  if (cache.checkCache(key)) {
    res.set("X-CACHE", "HIT");
    return res.json(cache.getCache(key) as TopAllTimeBody);
  }

  scoreboard.getByScoreCount((_err, result): Response | void => {
    if (!result || result.length === 0) {
      return res.json({
        status: "error",
        error: "No results found",
        scores: [],
      });
    }

    const registered = result[1]?.[0];
    const players = result[2]?.[0];
    if (!registered || !players) {
      throw new Error("Scoreboard counts are missing");
    }

    const response: TopAllTimeBody = {
      status: "success",
      scores: result[0],
      registered_count: registered["registered_count"],
      player_count: players["player_count"],
    };

    cache.saveCache(key, response);
    cache.changeTTL(key, 30);
    res.set("X-CACHE", "MISS");

    res.json(response);
  });
};

export { TopAllTime };
