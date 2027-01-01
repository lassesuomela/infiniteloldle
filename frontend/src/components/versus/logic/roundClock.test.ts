import { describe, expect, it } from "vitest";
import {
  extraBlur,
  formatClock,
  remainingMs,
  roundNow,
  secondsUntil,
  sharpness,
} from "./roundClock";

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

describe("sharpness", () => {
  it("is full after three quarters of the time limit", () => {
    expect(sharpness(1000, 60, 1000)).toBe(0);
    expect(sharpness(1000, 60, 23_500)).toBeCloseTo(0.5);
    expect(sharpness(1000, 60, 46_000)).toBe(1);
  });

  it("uses 90 seconds when the limit is off", () => {
    expect(sharpness(0, null, 33_750)).toBeCloseTo(0.5);
  });

  it("stays within bounds before the start and long after", () => {
    expect(sharpness(5000, 60, 0)).toBe(0);
    expect(sharpness(null, 60, 10_000)).toBe(0);
    expect(sharpness(0, 60, 1_000_000)).toBe(1);
  });
});

describe("extraBlur", () => {
  it("adds what the picture lacks, as Gaussian blurs add up", () => {
    expect(extraBlur(0.05, 0.03)).toBeCloseTo(0.04);
    expect(extraBlur(0.02, 0)).toBeCloseTo(0.02);
  });

  it("adds nothing to a picture already blurred enough", () => {
    expect(extraBlur(0.01, 0.02)).toBe(0);
    expect(extraBlur(0, 0)).toBe(0);
  });
});
