import type { Response } from "express";
import type { Cached } from "../services/responseCache";

export const setCacheHeaders = (
  res: Response,
  cached: Cached<unknown>,
): void => {
  res.set("X-CACHE", cached.hit ? "HIT" : "MISS");
  if (cached.hit) {
    res.set("X-CACHE-REMAINING", new Date(cached.expiresAt ?? 0).toISOString());
  }
};
