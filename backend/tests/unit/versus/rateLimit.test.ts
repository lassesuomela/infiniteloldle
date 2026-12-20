import { createRateLimiter } from "../../../sockets/rateLimit";

describe("rate limiter", () => {
  it("allows a burst, then refills over time", () => {
    const limiter = createRateLimiter({ burst: 2, perSecond: 1 });

    expect([1, 2, 3].map(() => limiter.allow("a", 0))).toEqual([
      true,
      true,
      false,
    ]);
    expect(limiter.allow("a", 500)).toBe(false);
    expect(limiter.allow("a", 1000)).toBe(true);
    expect(limiter.allow("b", 1000)).toBe(true);
  });

  it("never saves up more than the burst", () => {
    const limiter = createRateLimiter({ burst: 2, perSecond: 1 });
    limiter.allow("a", 0);

    const later = [1, 2, 3].map(() => limiter.allow("a", 60_000));

    expect(later).toEqual([true, true, false]);
  });

  it("keeps what was left when the clock steps back", () => {
    const limiter = createRateLimiter({ burst: 2, perSecond: 1 });
    limiter.allow("a", 60_000);

    expect(limiter.allow("a", 23_000)).toBe(true);
    expect(limiter.allow("a", 23_000)).toBe(false);
    expect(limiter.allow("a", 24_000)).toBe(true);
  });

  it("keeps at most the key limit, dropping the least recently used", () => {
    const limiter = createRateLimiter({ burst: 2, perSecond: 1, maxKeys: 3 });
    limiter.allow("a", 0);
    limiter.allow("a", 0);
    limiter.allow("b", 0);
    limiter.allow("c", 0);
    // "a" is used again, so "b" is now the oldest.
    expect(limiter.allow("a", 0)).toBe(false);

    limiter.allow("d", 0);

    expect(limiter.size()).toBe(3);
    // "a" kept its empty bucket; "b" was dropped and starts full.
    expect(limiter.allow("a", 0)).toBe(false);
    expect([limiter.allow("b", 0), limiter.allow("b", 0)]).toEqual([
      true,
      true,
    ]);
  });

  it("stays fast however many keys are held", () => {
    const limiter = createRateLimiter({ burst: 30, perSecond: 0.5 });
    const time = (from: number) => {
      const start = process.hrtime.bigint();
      for (let i = from; i < from + 10_000; i++) limiter.allow(`k${i}`, i);
      return Number(process.hrtime.bigint() - start);
    };
    time(0);
    const full = time(10_000);
    const fuller = time(20_000);

    expect(limiter.size()).toBe(10_000);
    // Scanning every key on each call made this hundreds of times slower.
    expect(fuller).toBeLessThan(full * 5 + 20_000_000);
  });
});
