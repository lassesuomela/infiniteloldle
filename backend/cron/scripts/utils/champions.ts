import { logger } from "../../../configs/logger";
import * as championRepo from "../../../models/v2/champion";
import type { NewChampion } from "../../../models/v2/champion";
import * as patchRepo from "../../../models/v2/patch";
import { fetchClientChampion, fetchPositions, fetchRoles } from "./clientData";
import { fetchChampions, fetchLatestPatch, type ChampionData } from "./ddragon";
import { images } from "./images";
import { saveAll } from "./saveAll";
import {
  fetchGender,
  fetchRegionsAndReleases,
  universeSlug,
  type Origin,
} from "./universe";

type SharedSources = {
  roles: Map<number, string[]>;
  positions: Map<number, string[]>;
  origins: Map<string, Origin>;
};

const required = (field: string, value: string | null | undefined): string => {
  if (!value) throw new Error(`No ${field} found`);
  return value;
};

async function buildChampion(
  champion: ChampionData,
  { roles, positions, origins }: SharedSources,
): Promise<Omit<NewChampion, "skins" | "abilities">> {
  const [{ damageType }, gender] = await Promise.all([
    fetchClientChampion(champion.key),
    fetchGender(champion.id),
  ]);
  const origin = origins.get(universeSlug(champion.id));

  return {
    championKey: champion.id,
    name: champion.name,
    title: champion.title,
    resource: champion.resource,
    rangeType: champion.rangeType,
    gender,
    position: required("position", positions.get(champion.key)?.join(",")),
    genre: required("genre", roles.get(champion.key)?.join(",")),
    damageType: required("damageType", damageType),
    region: required("region", origin?.region),
    released: required("released", origin?.released),
  };
}

async function saveChampion(champion: ChampionData, sources: SharedSources) {
  const row = await buildChampion(champion, sources);

  await images.saveIcon(champion);
  const abilities = await saveAll(
    champion.abilities,
    ({ key }) => ({ champion: champion.id, ability: key }),
    (ability) => images.saveAbilityIcon(champion.id, ability),
  );
  if (abilities.length < champion.abilities.length) {
    throw new Error("Ability icons are missing");
  }
  // saveNewSkins picks up a skin whose splash failed here.
  const skins = await saveAll(
    champion.skins,
    ({ num }) => ({ champion: champion.id, skinNum: num }),
    ({ num }) => images.saveSplash(champion, num),
  );
  if (skins.length === 0) throw new Error("No splash art found");

  await championRepo.create({
    ...row,
    skins: skins.map(({ num, name }) => ({ key: String(num), name })),
    abilities: abilities.map(({ key, name }) => ({ key, name })),
  });
}

/**
 * Adds the champions the database lacks, with their skins and abilities.
 * Returns how many could not be saved. Those are tried again on the next run,
 * and the patch is recorded only once none are left.
 */
export async function saveNewChampions(): Promise<number> {
  const patch = await fetchLatestPatch();
  const [champions, existing] = await Promise.all([
    fetchChampions(patch),
    championRepo.findAllNamesAndKeys(),
  ]);
  const existingKeys = new Set(
    existing.map(({ championKey }) => championKey?.toLowerCase()),
  );
  const missing = champions.filter(
    ({ id }) => !existingKeys.has(id.toLowerCase()),
  );
  logger.info(
    { patch, missing: missing.map(({ id }) => id) },
    "Compared champions",
  );

  let failures = 0;
  if (missing.length > 0) {
    const [roles, positions, origins] = await Promise.all([
      fetchRoles(),
      fetchPositions(),
      fetchRegionsAndReleases(),
    ]);
    for (const champion of missing) {
      try {
        await saveChampion(champion, { roles, positions, origins });
        logger.info({ champion: champion.id }, "Saved champion");
      } catch (err) {
        failures++;
        logger.error(
          { err, champion: champion.id },
          "Failed to save champion, will retry on the next run",
        );
      }
    }
  }

  if (failures === 0) await patchRepo.record(patch);
  return failures;
}
