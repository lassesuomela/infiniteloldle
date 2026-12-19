import { describe, expect, it } from "vitest";
import { resultClass } from "./resultClass";

describe("resultClass", () => {
  it.each([
    [true, "correct"],
    ["=", "correct"],
    [false, "incorrect"],
    ["partial", "partial"],
    ["<", "incorrect-less"],
    [">", "incorrect-greater"],
  ] as const)("maps %s to %s", (match, expected) => {
    expect(resultClass(match, false)).toBe(expected);
    expect(resultClass(match, true)).toBe(`cb-${expected}`);
  });
});
