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
});
