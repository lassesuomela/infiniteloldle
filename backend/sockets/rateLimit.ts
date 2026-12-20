export type Rule = { burst: number; perSecond: number };

const MAX_BUCKETS = 10_000;

// Token buckets kept by user or address, so reconnecting doesn't reset them.
export function createRateLimiter({ burst, perSecond }: Rule) {
  const buckets = new Map<string | number, { tokens: number; at: number }>();
  const refilled = (bucket: { tokens: number; at: number }, now: number) =>
    // The wall clock can step back, which mustn't count against anyone.
    Math.min(
      burst,
      bucket.tokens + (Math.max(now - bucket.at, 0) / 1000) * perSecond,
    );

  return {
    allow(key: string | number, now = Date.now()): boolean {
      if (buckets.size >= MAX_BUCKETS) {
        for (const [other, bucket] of buckets) {
          if (refilled(bucket, now) >= burst) buckets.delete(other);
        }
      }
      const bucket = buckets.get(key);
      const tokens = bucket ? refilled(bucket, now) : burst;
      const allowed = tokens >= 1;
      buckets.set(key, { tokens: allowed ? tokens - 1 : tokens, at: now });
      return allowed;
    },
  };
}
