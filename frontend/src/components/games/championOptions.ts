import type { ChampionListItem } from "../../types/api";

export interface ChampionOption {
  value: string;
  label: string;
  image: string;
}

export const toChampionOptions = (
  champions: readonly ChampionListItem[],
  guessedChampionKeys: readonly string[],
): ChampionOption[] => {
  const guessed = new Set(guessedChampionKeys);

  return champions
    .flatMap((champion) =>
      champion.value !== null &&
      champion.image !== null &&
      !guessed.has(champion.value)
        ? [
            {
              value: champion.value,
              label: champion.value,
              image: champion.image,
            },
          ]
        : [],
    )
    .sort((a, b) => a.value.localeCompare(b.value));
};
