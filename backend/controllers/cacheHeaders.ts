import type { Response } from "express";
import type { Cached } from "../services/responseCache";

export const setCacheHeaders = (
  res: Response,
  cached: Cached<unknown>,
  { remaining = false, miss = false } = {},
): void => {
  if (cached.hit) {
    res.set("X-CACHE", "HIT");
    if (remaining) {
      res.set(
        "X-CACHE-REMAINING",
        new Date(cached.expiresAt ?? 0).toISOString(),
      );
    }
  } else if (miss) {
    res.set("X-CACHE", "MISS");
  }
};
