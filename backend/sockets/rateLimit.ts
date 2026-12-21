export type Rule = { burst: number; perSecond: number; maxKeys?: number };

// Token buckets kept by user or address, so reconnecting doesn't reset them.
export function createRateLimiter({
  burst,
  perSecond,
  maxKeys = 10_000,
}: Rule) {
  // A Map iterates in insertion order, so re-inserting on use keeps the least
  // recently used key first, and evicting it costs O(1).
  const buckets = new Map<string | number, { tokens: number; at: number }>();
  const refilled = (bucket: { tokens: number; at: number }, now: number) =>
    // The wall clock can step back, which mustn't count against anyone.
    Math.min(
      burst,
      bucket.tokens + (Math.max(now - bucket.at, 0) / 1000) * perSecond,
    );

  return {
    allow(key: string | number, now = Date.now()): boolean {
      const bucket = buckets.get(key);
      const tokens = bucket ? refilled(bucket, now) : burst;
      const allowed = tokens >= 1;
      buckets.delete(key);
      buckets.set(key, { tokens: allowed ? tokens - 1 : tokens, at: now });
      if (buckets.size > maxKeys) {
        const oldest = buckets.keys().next();
        if (!oldest.done) buckets.delete(oldest.value);
      }
      return allowed;
    },
    size: () => buckets.size,
  };
}
