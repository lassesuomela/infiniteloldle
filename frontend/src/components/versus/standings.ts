import type {
  VersusPlayer,
  VersusRoundResult,
  VersusRoundSummary,
} from "../../types/versus";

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
  const before = history[history.length - 2]?.results
    .map((result) => result.playerId)
    .filter((id) => present.has(id));
  const times = latest.results.flatMap(solveMs);
  return latest.results.map((result, index) => {
    const previous = before?.indexOf(result.playerId) ?? -1;
    const [time] = solveMs(result);
    return {
      ...result,
      rank: index + 1,
      change: previous === -1 ? null : previous - index,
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

// Players with the same score share a place, and the next one skips ahead
// (1, 1, 3). The server's order only breaks ties for listing.
export function placings(players: VersusPlayer[]): number[] {
  return players.map(
    (player) =>
      1 + players.filter((other) => other.score > player.score).length,
  );
}

export function leaders(players: VersusPlayer[]): VersusPlayer[] {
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
