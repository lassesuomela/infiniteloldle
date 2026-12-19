import type { ChampionResult } from "../../../../types/api";
import ResultTile from "../ui/ResultTile";

export const championRow = (
  result: ChampionResult,
  isColorBlindMode: boolean,
) => (
  <ResultTile
    key={result.key}
    id={`championImg-${result.key}`}
    imageSrc={`/champions/${result.key}.webp`}
    alt={result.key}
    tooltip={result.name}
    isCorrect={result.isCorrect}
    isColorBlindMode={isColorBlindMode}
  />
);

export const championVictory = (result: { key: string; name: string }) => ({
  name: result.name,
  imageSrc: `/champions/${result.key}.webp`,
});
