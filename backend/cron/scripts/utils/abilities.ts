import { logger } from "../../../configs/logger";
import * as abilityRepo from "../../../models/v2/ability";
import * as championRepo from "../../../models/v2/champion";
import { fetchChampions, fetchLatestPatch } from "./ddragon";
import { images } from "./images";
import { saveAll } from "./saveAll";
import { championIds, keysByChampion } from "./savedKeys";

/** Adds missing abilities. Returns how many had no usable icon. */
export async function saveNewAbilities(): Promise<number> {
  const [champions, records, savedAbilities] = await Promise.all([
    fetchLatestPatch().then(fetchChampions),
    championRepo.findAll(),
    abilityRepo.findAllKeys(),
  ]);
  const idOf = championIds(records);
  const savedKeys = keysByChampion(savedAbilities);

  let failures = 0;
  for (const champion of champions) {
    const championId = idOf.get(champion.id.toLowerCase());
    if (championId === undefined) {
      logger.warn(
        { champion: champion.id },
        "Champion not saved, no abilities",
      );
      continue;
    }
    const missing = champion.abilities.filter(
      ({ key }) => !savedKeys.get(championId)?.has(key),
    );
    if (missing.length === 0) continue;

    const saved = await saveAll(
      missing,
      ({ key }) => ({ champion: champion.id, ability: key }),
      (ability) => images.saveAbilityIcon(champion.id, ability),
    );
    failures += missing.length - saved.length;
    if (saved.length === 0) continue;

    await abilityRepo.createForChampion(
      championId,
      saved.map(({ key, name }) => ({ key, name })),
    );
    logger.info(
      { champion: champion.id, abilities: saved.map(({ key }) => key) },
      "Saved abilities",
    );
  }
  return failures;
}
