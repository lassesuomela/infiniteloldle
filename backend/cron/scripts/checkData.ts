import { logger } from "../../configs/logger";
import * as championRepo from "../../models/v2/champion";
import { compareData } from "./utils/compareData";
import { fetchChampions, fetchLatestPatch } from "./utils/ddragon";
import { images } from "./utils/images";
import { runJob } from "./utils/runJob";

/** Reports what the database and image folders lack. Changes nothing. */
async function checkData(): Promise<number> {
  const [upstream, saved] = await Promise.all([
    fetchLatestPatch().then(fetchChampions),
    championRepo.findAllWithSkinsAndAbilities(),
  ]);
  const { missing, outdated } = compareData(upstream, saved);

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
    ])
  ).flat();

  for (const item of outdated) logger.info({ item }, "Outdated");
  for (const item of missing) logger.error({ item }, "Missing");
  for (const file of missingImages) logger.error({ file }, "Missing picture");
  logger.info(
    {
      champions: saved.length,
      skins: named("skins").length,
      abilities: named("abilities").length,
      missing: missing.length,
      missingImages: missingImages.length,
      outdated: outdated.length,
    },
    "Compared the database with DDragon",
  );
  return missing.length + missingImages.length;
}

void runJob("checkData", checkData);
