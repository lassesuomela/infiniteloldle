import { describe, expect, it } from "vitest";
import { formatClock, remainingMs, roundNow, secondsUntil } from "./roundClock";

describe("round clock", () => {
  it("freezes at the moment of a pause", () => {
    const pause = { since: 4000, resumesAt: 34_000, waitingFor: [] };
    expect(roundNow(pause, 20_000)).toBe(4000);
    expect(roundNow(null, 20_000)).toBe(20_000);
  });

  it("counts down to the end and never below zero", () => {
    expect(remainingMs(90_000, 38_000)).toBe(52_000);
    expect(remainingMs(90_000, 95_000)).toBe(0);
  });

  it("has nothing to count without a time limit", () => {
    expect(remainingMs(null, 38_000)).toBeNull();
  });

  it("rounds a countdown up to whole seconds", () => {
    expect(secondsUntil(3000, 0)).toBe(3);
    expect(secondsUntil(3000, 1)).toBe(3);
    expect(secondsUntil(3000, 2999)).toBe(1);
    expect(secondsUntil(3000, 4000)).toBe(0);
  });

  it.each([
    [0, "0:00"],
    [52_000, "0:52"],
    [51_001, "0:52"],
    [76_000, "1:16"],
    [600_000, "10:00"],
  ])("formats %i ms as %s", (ms, text) => {
    expect(formatClock(ms)).toBe(text);
  });
});
