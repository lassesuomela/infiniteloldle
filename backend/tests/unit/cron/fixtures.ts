import type { ChampionData } from "../../../cron/scripts/utils/ddragon";

export const championData = (
  overrides: Partial<ChampionData> = {},
): ChampionData => ({
  key: 805,
  id: "Locke",
  name: "Locke",
  title: "the Ashen Exorcist",
  resource: "Mana",
  rangeType: "Melee",
  iconUrl: "https://x/Locke.png",
  skins: [
    { num: 0, name: "default" },
    { num: 1, name: "High Noon Locke" },
  ],
  abilities: (["P", "Q", "W", "E", "R"] as const).map((key) => ({
    key,
    name: `Ability ${key}`,
    iconUrl: `https://x/${key}.png`,
  })),
  ...overrides,
});
