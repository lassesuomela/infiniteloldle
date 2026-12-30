import { z } from "zod";
import type { AbilityKey } from "../../../generated/prisma";
import { getJson } from "./http";

const BASE = "https://ddragon.leagueoflegends.com";
const MIN_RANGED_ATTACK_RANGE = 350;

const SUMMONERS_RIFT = "11";
// Longer ids are copies for other modes (323075 is Arena's Thornmail). DDragon
// says some of them are sold on Summoner's Rift too.
const MAX_STANDARD_ITEM_ID = 9999;

const versionsSchema = z.tuple([z.string()], z.string());

const imageSchema = z.object({ full: z.string() });
const abilitySchema = z.object({ name: z.string().min(1), image: imageSchema });

const championSchema = z.object({
  key: z.coerce.number().int(),
  id: z.string().min(1),
  name: z.string().min(1),
  title: z.string().min(1),
  partype: z.string(),
  image: imageSchema,
  stats: z.object({ attackrange: z.number() }),
  passive: abilitySchema,
  spells: z.tuple([abilitySchema, abilitySchema, abilitySchema, abilitySchema]),
  skins: z.array(
    z.object({
      num: z.number().int(),
      name: z.string().min(1),
      parentSkin: z.number().optional(),
    }),
  ),
});

const championsSchema = z.object({
  data: z.record(z.string(), championSchema),
});

const itemsSchema = z.object({
  data: z.record(
    z.string(),
    z.object({
      name: z.string(),
      image: imageSchema,
      gold: z.object({ purchasable: z.boolean() }),
      maps: z.record(z.string(), z.boolean()),
      inStore: z.boolean().optional(),
      specialRecipe: z.number().optional(),
    }),
  ),
});

export type ChampionData = {
  key: number;
  id: string;
  name: string;
  title: string;
  resource: string;
  rangeType: string;
  iconUrl: string;
  skins: { num: number; name: string }[];
  abilities: { key: AbilityKey; name: string; iconUrl: string }[];
};

export async function fetchLatestPatch(): Promise<string> {
  const [latest] = await getJson(`${BASE}/api/versions.json`, versionsSchema);
  return latest;
}

const toChampionData = (
  champion: z.infer<typeof championSchema>,
  patch: string,
): ChampionData => {
  const images = `${BASE}/cdn/${patch}/img`;
  const [q, w, e, r] = champion.spells;
  const spell = (key: AbilityKey, { name, image }: typeof q) => ({
    key,
    name: name.trim(),
    iconUrl: `${images}/spell/${image.full}`,
  });

  return {
    key: champion.key,
    id: champion.id,
    name: champion.name,
    title: champion.title,
    resource: ["", "None"].includes(champion.partype)
      ? "Manaless"
      : champion.partype,
    rangeType:
      champion.stats.attackrange >= MIN_RANGED_ATTACK_RANGE
        ? "Ranged"
        : "Melee",
    iconUrl: `${images}/champion/${champion.image.full}`,
    // Chromas are listed as skins with a parentSkin and have no splash art.
    skins: champion.skins
      .filter((skin) => skin.parentSkin === undefined)
      .map(({ num, name }) => ({ num, name })),
    abilities: [
      {
        key: "P",
        name: champion.passive.name.trim(),
        iconUrl: `${images}/passive/${champion.passive.image.full}`,
      },
      spell("Q", q),
      spell("W", w),
      spell("E", e),
      spell("R", r),
    ],
  };
};

export async function fetchChampions(patch: string): Promise<ChampionData[]> {
  const { data } = await getJson(
    `${BASE}/cdn/${patch}/data/en_US/championFull.json`,
    championsSchema,
  );
  return Object.values(data).map((champion) => toChampionData(champion, patch));
}

export const splashUrl = (championId: string, skinNum: number): string =>
  `${BASE}/cdn/img/champion/splash/${championId}_${skinNum}.jpg`;

export type ItemData = {
  itemId: number;
  name: string;
  iconUrl: string;
  isSold: boolean;
  /** The item this one is made from without buying it, as Muramana from Manamune. */
  upgradeOf: number | null;
};

export async function fetchItems(patch: string): Promise<ItemData[]> {
  const { data } = await getJson(
    `${BASE}/cdn/${patch}/data/en_US/item.json`,
    itemsSchema,
  );
  return Object.entries(data).map(([id, item]) => {
    const itemId = Number(id);
    return {
      itemId,
      name: item.name.trim(),
      iconUrl: `${BASE}/cdn/${patch}/img/item/${item.image.full}`,
      isSold:
        itemId <= MAX_STANDARD_ITEM_ID &&
        item.gold.purchasable &&
        item.inStore !== false &&
        item.maps[SUMMONERS_RIFT] === true,
      upgradeOf: item.specialRecipe ?? null,
    };
  });
}
