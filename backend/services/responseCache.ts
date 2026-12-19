import * as cache from "../middleware/cache";

export type Cached<T> = { value: T; hit: boolean; expiresAt?: number };

export const playerCacheKey = (token: string): string => `/user:${token}`;

export const forgetPlayer = (token: string): void => {
  cache.deleteCache(playerCacheKey(token));
};

export async function remember<T>(
  key: string,
  ttlSeconds: number,
  load: () => Promise<T>,
): Promise<Cached<T>> {
  if (cache.checkCache(key)) {
    return {
      value: cache.getCache(key) as T,
      hit: true,
      expiresAt: cache.getTtl(key),
    };
  }
  const value = await load();
  // "Not found" is never cached, so it can't hide something created a moment later.
  if (value !== null) {
    cache.saveCache(key, value);
    cache.changeTTL(key, ttlSeconds);
  }
  return { value, hit: false };
}
