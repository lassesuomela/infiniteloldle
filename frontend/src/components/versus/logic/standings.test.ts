import { describe, expect, it } from "vitest";
import {
  bestRound,
  firstSolver,
  leaders,
  ordinal,
  placings,
  roundRows,
  roundsWon,
} from "./standings";
import { result, summary } from "../testing/testData";

const solved = (elapsedMs: number, total: number, points = 1) => ({
  solved: true,
  elapsedMs,
  total,
  points,
});

// The server lists each round's results in standings order.
const first = summary(1, [
  result(1, "Player 1", solved(14_000, 100)),
  result(2, "Player 2", solved(22_000, 80)),
  result(3, "Player 3"),
]);
const second = summary(2, [
  result(2, "Player 2", solved(18_000, 180)),
  result(1, "Player 1", solved(44_000, 140)),
  result(3, "Player 3"),
]);

describe("roundRows", () => {
  it("ranks the latest round and shows places gained and lost", () => {
    expect(
      roundRows([first, second]).map((r) => [
        r.nickname,
        r.rank,
        r.change,
        r.solveOrder,
      ]),
    ).toEqual([
      ["Player 2", 1, 1, 1],
      ["Player 1", 2, -1, 2],
      ["Player 3", 3, 0, null],
    ]);
  });

  it("has no change in the first round", () => {
    expect(roundRows([first]).map((r) => r.change)).toEqual([null, null, null]);
  });

  it("ignores players who have left since the round before", () => {
    const later = summary(2, [
      result(1, "Player 1", { total: 100 }),
      result(3, "Player 3"),
    ]);
    expect(roundRows([first, later]).map((r) => r.change)).toEqual([0, 0]);
  });

  it("shares a rank on equal totals and counts the change from it", () => {
    const tied = summary(1, [
      result(1, "Player 1", { total: 100 }),
      result(2, "Player 2", { total: 100 }),
      result(3, "Player 3", { total: 40 }),
    ]);
    const later = summary(2, [
      result(2, "Player 2", { total: 180 }),
      result(1, "Player 1", { total: 100 }),
      result(3, "Player 3", { total: 100 }),
    ]);
    expect(roundRows([tied]).map((r) => r.rank)).toEqual([1, 1, 3]);
    expect(
      roundRows([tied, later]).map((r) => [r.nickname, r.rank, r.change]),
    ).toEqual([
      ["Player 2", 1, 0],
      ["Player 1", 2, -1],
      ["Player 3", 2, 1],
    ]);
  });

  it("shares the solve order on a tie", () => {
    const tie = summary(1, [
      result(1, "Player 1", solved(5000, 1)),
      result(2, "Player 2", solved(5000, 1)),
      result(3, "Player 3", solved(9000, 1)),
    ]);
    expect(roundRows([tie]).map((r) => r.solveOrder)).toEqual([1, 1, 3]);
  });

  it("is empty without history", () => {
    expect(roundRows([])).toEqual([]);
  });
});

describe("round winners", () => {
  const nobody = summary(3, [result(1, "Player 1"), result(2, "Player 2")]);

  it("is the fastest solver", () => {
    expect(firstSolver(second)?.nickname).toBe("Player 2");
  });

  it("is nobody when nobody solved it", () => {
    expect(firstSolver(nobody)).toBeNull();
  });

  it("counts rounds won per player", () => {
    expect([...roundsWon([first, second, nobody])]).toEqual([
      [1, 1],
      [2, 1],
    ]);
    expect(roundsWon([]).size).toBe(0);
  });

  it("finds a player's fastest solve", () => {
    const fast = summary(3, [result(1, "Player 1", solved(9000, 200))], {
      answer: { name: "Garen", key: "Garen", title: null },
    });
    expect(bestRound([first, second, fast], 1)).toEqual({
      number: 3,
      name: "Garen",
      elapsedMs: 9000,
    });
    expect(bestRound([first, second], 3)).toBeNull();
    expect(bestRound([], 1)).toBeNull();
  });
});

describe("ordinal", () => {
  it.each([
    [1, "1st"],
    [2, "2nd"],
    [3, "3rd"],
    [4, "4th"],
    [8, "8th"],
  ])("%i is %s", (n, text) => {
    expect(ordinal(n)).toBe(text);
  });
});

const scored = (...scores: number[]) =>
  scores.map((score, index) => ({ playerId: index + 1, score }));

describe("placings", () => {
  it.each([
    { scores: [300, 200, 100], places: [1, 2, 3] },
    { scores: [300, 300, 100], places: [1, 1, 3] },
    { scores: [300, 200, 200, 100], places: [1, 2, 2, 4] },
    { scores: [], places: [] },
  ])("ranks the scores $scores as $places", ({ scores, places }) => {
    expect(placings(scores)).toEqual(places);
  });
});

describe("leaders", () => {
  it.each([
    { scores: [300, 200], ids: [1] },
    { scores: [300, 300, 100], ids: [1, 2] },
    { scores: [0, 0], ids: [] },
    { scores: [], ids: [] },
  ])("of the scores $scores are $ids", ({ scores, ids }) => {
    expect(leaders(scored(...scores)).map((p) => p.playerId)).toEqual(ids);
  });
});
