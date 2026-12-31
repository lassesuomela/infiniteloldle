import "dotenv/config";
import { logger } from "../../configs/logger";
import * as championRepo from "../../models/v2/champion";
import * as itemRepo from "../../models/v2/item";
import { compareData } from "./utils/compareData";
import { compareItems } from "./utils/compareItems";
import { fetchChampions, fetchItems, fetchLatestPatch } from "./utils/ddragon";
import { images } from "./utils/images";
import { runJob } from "./utils/runJob";

/** Reports what the database and image folders lack. Changes nothing. */
async function checkData(): Promise<number> {
  const patch = await fetchLatestPatch();
  const [upstream, upstreamItems, saved, savedItems] = await Promise.all([
    fetchChampions(patch),
    fetchItems(patch),
    championRepo.findAllWithSkinsAndAbilities(),
    itemRepo.findAll(),
  ]);
  const champions = compareData(upstream, saved);
  const items = compareItems(upstreamItems, savedItems);
  const missing = [
    ...champions.missing,
    ...items.missing.map(({ itemId, name }) => `item ${itemId} ${name}`),
  ];
  const outdated = [
    ...champions.outdated,
    ...items.renamed.map((change) => `item ${change}`),
  ];

  const icons = saved.map(({ championKey }) => String(championKey));
  const named = (kind: "skins" | "abilities") =>
    saved.flatMap((champion) =>
      champion[kind].map(({ key }) => `${champion.championKey}_${key}`),
    );
  const missingImages = (
    await Promise.all([
      images.missing("icons", icons),
      images.missing("smallIcons", icons),
      images.missing("splash", named("skins")),
      images.missing("abilities", named("abilities")),
      images.missing(
        "items",
        savedItems.map(({ itemId }) => String(itemId)),
      ),
    ])
  ).flat();

  for (const item of outdated) logger.info({ item }, "Outdated");
  for (const item of items.removed) logger.info({ item }, "No longer sold");
  for (const item of missing) logger.error({ item }, "Missing");
  for (const file of missingImages) logger.error({ file }, "Missing picture");
  logger.info(
    {
      champions: saved.length,
      skins: named("skins").length,
      abilities: named("abilities").length,
      items: savedItems.length,
      missing: missing.length,
      missingImages: missingImages.length,
      outdated: outdated.length,
      noLongerSold: items.removed.length,
    },
    "Compared the database with DDragon",
  );
  return missing.length + missingImages.length;
}

void runJob("checkData", checkData);
