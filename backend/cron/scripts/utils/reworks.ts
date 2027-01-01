import pLimit from "p-limit";
import { logger } from "../../../configs/logger";
import * as championRepo from "../../../models/v2/champion";
import type { NewTexts } from "../../../models/v2/champion";
import { isSameName, type SavedChampion } from "./compareData";
import { fetchChampions, fetchLatestPatch, type ChampionData } from "./ddragon";
import { images, type Picture } from "./images";
import { saveAll } from "./saveAll";

const CHAMPIONS_AT_ONCE = 2;
// Riot redraws single icons and adjusts single abilities without a rework.
const MIN_CHANGED_ABILITIES = 3;
const BASE_SKIN = 0;

type Rework = {
  champion: ChampionData;
  row: SavedChampion;
  texts: NewTexts;
  changes: string[];
  checkByHand: string[];
};

const renamed = (was: string | null | undefined, now: string): boolean =>
  !!was && !isSameName(was, now);

const nameOf = (rows: { key: string; name: string }[], key: string) =>
  rows.find((row) => row.key === key)?.name;

/** The skins that have a row. `saveNewSkins` adds the others. */
const savedSkins = ({ skins }: ChampionData, row: SavedChampion) =>
  skins
    .map(({ num, name }) => ({ num, key: String(num), name }))
    .filter(({ key }) => nameOf(row.skins, key) !== undefined);

/** The abilities that have a row. `saveNewAbilities` adds the others. */
const savedAbilities = ({ abilities }: ChampionData, row: SavedChampion) =>
  abilities.filter(({ key }) => nameOf(row.abilities, key) !== undefined);

const hasNewArt = async (download: Promise<Picture[]>): Promise<boolean> => {
  const changed = await Promise.all(
    (await download).map((picture) => images.hasChanged(picture)),
  );
  return changed.includes(true);
};

/** What Riot has changed about a champion, or `null` if it wasn't reworked. */
async function findRework(
  champion: ChampionData,
  row: SavedChampion,
): Promise<Rework | null> {
  const skins = savedSkins(champion, row);
  const abilities = savedAbilities(champion, row);
  const [newSplash, newIcons] = await Promise.all([
    hasNewArt(images.fetchSplash(champion, BASE_SKIN)),
    Promise.all(
      abilities.map((ability) =>
        hasNewArt(images.fetchAbilityIcon(champion.id, ability)),
      ),
    ),
  ]);

  const redrawn = abilities.filter((_, index) => newIcons[index]);
  const texts: NewTexts = {
    ...(renamed(row.name, champion.name) && { name: champion.name }),
    ...(renamed(row.title, champion.title) && { title: champion.title }),
    skins: skins
      .filter(({ key, name }) => renamed(nameOf(row.skins, key), name))
      .map(({ key, name }) => ({ key, name })),
    abilities: abilities
      .filter(({ key, name }) => renamed(nameOf(row.abilities, key), name))
      .map(({ key, name }) => ({ key, name })),
  };
  const changedAbilities = new Set(
    [...redrawn, ...texts.abilities].map(({ key }) => key),
  );
  if (!newSplash && changedAbilities.size < MIN_CHANGED_ABILITIES) return null;

  const change = (label: string, was: string | null | undefined, now: string) =>
    `${label} "${was}" is now "${now}"`;
  return {
    champion,
    row,
    texts,
    changes: [
      ...(newSplash ? ["new base splash"] : []),
      ...(texts.name ? [change("name", row.name, texts.name)] : []),
      ...(texts.title ? [change("title", row.title, texts.title)] : []),
      ...texts.abilities.map(({ key, name }) =>
        change(`ability ${key}`, nameOf(row.abilities, key), name),
      ),
      ...(redrawn.length > 0
        ? [`new ability icons: ${redrawn.map(({ key }) => key).join(", ")}`]
        : []),
      ...texts.skins.map(({ key, name }) =>
        change(`skin ${key}`, nameOf(row.skins, key), name),
      ),
    ],
    checkByHand: (["resource", "rangeType"] as const)
      .filter((field) => row[field] !== champion[field])
      .map(
        (field) =>
          `${field} is "${row[field]}", DDragon has "${champion[field]}"`,
      ),
  };
}

/** Every picture of the champion. Throws if one is missing. */
async function downloadPictures({ champion, row }: Rework): Promise<Picture[]> {
  const splash = (num: number) => ({
    picture: `splash ${num}`,
    download: () => images.fetchSplash(champion, num),
  });
  const downloads = [
    { picture: "icon", download: () => images.fetchIcon(champion) },
    ...savedSkins(champion, row)
      .filter(({ num }) => num !== BASE_SKIN)
      .map(({ num }) => splash(num)),
    ...savedAbilities(champion, row).map((ability) => ({
      picture: `ability ${ability.key}`,
      download: () => images.fetchAbilityIcon(champion.id, ability),
    })),
    // Last, so that a run that stops while writing finds the rework again.
    splash(BASE_SKIN),
  ];

  const pictures = new Map<string, Picture[]>();
  const saved = await saveAll(
    downloads,
    ({ picture }) => ({ champion: champion.id, picture }),
    async ({ picture, download }) => {
      pictures.set(picture, await download());
    },
  );
  if (saved.length < downloads.length) throw new Error("Pictures are missing");
  return downloads.flatMap(({ picture }) => pictures.get(picture) ?? []);
}

async function applyRework(rework: Rework): Promise<void> {
  const pictures = await downloadPictures(rework);
  await championRepo.updateTexts(rework.row.id, rework.texts);
  await images.write(pictures);
}

/**
 * Reports the champions Riot has reworked since they were saved, and with
 * `apply` gives them their new names and pictures. Returns how many could not
 * be compared or updated.
 */
export async function updateReworks({
  apply,
}: {
  apply: boolean;
}): Promise<number> {
  const patch = await fetchLatestPatch();
  const [champions, rows] = await Promise.all([
    fetchChampions(patch),
    championRepo.findAllWithSkinsAndAbilities(),
  ]);
  const rowOf = new Map(
    rows.map((row) => [row.championKey?.toLowerCase(), row]),
  );

  let failures = 0;
  const limit = pLimit(CHAMPIONS_AT_ONCE);
  const found = await Promise.all(
    champions.map((champion) =>
      limit(async () => {
        const row = rowOf.get(champion.id.toLowerCase());
        if (!row) return null;
        try {
          return await findRework(champion, row);
        } catch (err) {
          failures++;
          logger.error(
            { err, champion: champion.id },
            "Failed to compare champion",
          );
          return null;
        }
      }),
    ),
  );
  const reworks = found.filter((rework) => rework !== null);

  let updated = 0;
  for (const rework of reworks) {
    const { champion, changes, checkByHand } = rework;
    logger.info({ champion: champion.id, changes, checkByHand }, "Reworked");
    if (!apply) continue;
    try {
      await applyRework(rework);
      updated++;
      logger.info({ champion: champion.id }, "Updated champion");
    } catch (err) {
      failures++;
      logger.error({ err, champion: champion.id }, "Failed to update champion");
    }
  }

  logger.info(
    { patch, reworked: reworks.length, updated },
    apply ? "Updated reworks" : "Dry run, nothing changed. Update with --apply",
  );
  return failures;
}
