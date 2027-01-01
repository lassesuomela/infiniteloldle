import type { ChampionComparison } from "../../../../types/api";

// Which way the answer's release year lies from the guessed champion's.
export function releaseMark(match: ChampionComparison["sameReleaseYear"]) {
  switch (match) {
    case ">":
      return { symbol: "▲", meaning: "the answer came out later" };
    case "<":
      return { symbol: "▼", meaning: "the answer came out earlier" };
    default:
      return null;
  }
}
