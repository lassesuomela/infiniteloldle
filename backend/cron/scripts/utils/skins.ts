import { logger } from "../../../configs/logger";
import * as championRepo from "../../../models/v2/champion";
import * as skinRepo from "../../../models/v2/skin";
import { fetchChampions, fetchLatestPatch } from "./ddragon";
import { images } from "./images";
import { saveAll } from "./saveAll";
import { championIds, keysByChampion } from "./savedKeys";

/** Adds missing skins. Returns how many had no usable splash art. */
export async function saveNewSkins(): Promise<number> {
  const [champions, records, savedSkins] = await Promise.all([
    fetchLatestPatch().then(fetchChampions),
    championRepo.findAll(),
    skinRepo.findAllKeys(),
  ]);
  const idOf = championIds(records);
  const savedKeys = keysByChampion(savedSkins);

  let failures = 0;
  for (const champion of champions) {
    const championId = idOf.get(champion.id.toLowerCase());
    if (championId === undefined) {
      logger.warn({ champion: champion.id }, "Champion not saved, no skins");
      continue;
    }
    // By number, because Riot renames skins.
    const missing = champion.skins.filter(
      ({ num }) => !savedKeys.get(championId)?.has(String(num)),
    );
    if (missing.length === 0) continue;

    const saved = await saveAll(
      missing,
      ({ num }) => ({ champion: champion.id, skinNum: num }),
      ({ num }) => images.saveSplash(champion, num),
    );
    failures += missing.length - saved.length;
    if (saved.length === 0) continue;

    await skinRepo.createForChampion(
      championId,
      saved.map(({ num, name }) => ({ key: String(num), name })),
    );
    logger.info(
      { champion: champion.id, skins: saved.map(({ name }) => name) },
      "Saved skins",
    );
  }

  await skinRepo.syncSkinCounts();
  return failures;
}
