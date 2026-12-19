import type { ChampionListItem } from "../../../../types/api";

export type ChampionOption = {
  value: string;
  label: string;
  image: string;
};

export const toChampionOptions = (
  champions: readonly ChampionListItem[],
): ChampionOption[] =>
  champions
    .flatMap((champion) =>
      champion.value !== null && champion.image !== null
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
