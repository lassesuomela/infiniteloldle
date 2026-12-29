import type {
  VersusRoundResult,
  VersusRoundSummary,
} from "../../../types/versus";

export type RoundRow = VersusRoundResult & {
  rank: number;
  // Places gained since the round before; null in the first round.
  change: number | null;
  solveOrder: number | null;
};

const solveMs = (result: VersusRoundResult): number[] =>
  result.solved && result.elapsedMs !== null ? [result.elapsedMs] : [];

export function roundRows(history: VersusRoundSummary[]): RoundRow[] {
  const latest = history[history.length - 1];
  if (!latest) return [];
  const present = new Set(latest.results.map((result) => result.playerId));
  const before = (history[history.length - 2]?.results ?? []).filter((result) =>
    present.has(result.playerId),
  );
  const placesBefore = placings(before.map(({ total }) => total));
  const places = placings(latest.results.map(({ total }) => total));
  const times = latest.results.flatMap(solveMs);
  return latest.results.map((result, index) => {
    const rank = places[index] ?? index + 1;
    const previous =
      placesBefore[
        before.findIndex(({ playerId }) => playerId === result.playerId)
      ];
    const [time] = solveMs(result);
    return {
      ...result,
      rank,
      change: previous === undefined ? null : previous - rank,
      solveOrder:
        time === undefined
          ? null
          : 1 + times.filter((other) => other < time).length,
    };
  });
}

export function firstSolver(
  summary: VersusRoundSummary,
): VersusRoundResult | null {
  let first: VersusRoundResult | null = null;
  for (const result of summary.results) {
    const [time] = solveMs(result);
    if (time !== undefined && time < (first?.elapsedMs ?? Infinity)) {
      first = result;
    }
  }
  return first;
}

// Equal scores share a place and the next one skips ahead (1, 1, 3). The
// server's order only decides how they are listed.
export function placings(scores: number[]): number[] {
  return scores.map(
    (score) => 1 + scores.filter((other) => other > score).length,
  );
}

export function leaders<T extends { score: number }>(players: T[]): T[] {
  const top = Math.max(0, ...players.map((player) => player.score));
  return top > 0 ? players.filter((player) => player.score === top) : [];
}

export function roundsWon(history: VersusRoundSummary[]): Map<number, number> {
  const won = new Map<number, number>();
  for (const summary of history) {
    const winner = firstSolver(summary);
    if (winner) won.set(winner.playerId, (won.get(winner.playerId) ?? 0) + 1);
  }
  return won;
}

export function bestRound(
  history: VersusRoundSummary[],
  playerId: number,
): { number: number; name: string; elapsedMs: number } | null {
  let best: { number: number; name: string; elapsedMs: number } | null = null;
  for (const { number, answer, results } of history) {
    const own = results.find((result) => result.playerId === playerId);
    const [elapsedMs] = own ? solveMs(own) : [];
    if (elapsedMs !== undefined && elapsedMs < (best?.elapsedMs ?? Infinity)) {
      best = { number, name: answer.name, elapsedMs };
    }
  }
  return best;
}

export function ordinal(n: number): string {
  const suffixes: Record<number, string> = { 1: "st", 2: "nd", 3: "rd" };
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${(!teen && suffixes[n % 10]) || "th"}`;
}
