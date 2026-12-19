import { logger } from "../../configs/logger";
import * as abilityRepo from "../../models/v2/ability";
import * as skinRepo from "../../models/v2/skin";
import { GameError, NotFoundError } from "../errors";
import { cropCentreBase64, reencodeBase64 } from "../images";
import { remember, type Cached } from "../responseCache";
import { abilityOfDay } from "./abilityOfDay";

const TTL_SECONDS = 3600 * 12;

export type ClueSubject = { id: number; championKey: string | null };

const loadImage = async (
  fileName: string,
  notFoundMessage: string,
  read: () => Promise<string>,
): Promise<string> => {
  try {
    return await read();
  } catch (error) {
    logger.error({ err: error, imageName: fileName }, "Error processing image");
    throw new NotFoundError(notFoundMessage);
  }
};

export async function splashClueImage(
  champion: ClueSubject,
): Promise<Cached<string>> {
  const skins = await skinRepo.findByChampionId(champion.id);
  if (skins.length === 0) {
    throw new GameError("No skins found for this champion");
  }
  // Skin "0" is the default art, which gives too much away if there is another.
  const chosen =
    skins.find((skin) => skin.key !== "0") ??
    skins.find((skin) => skin.key === "0");
  if (!chosen) {
    throw new Error("No default skin");
  }
  const fileName = `${champion.championKey}_${chosen.key}.webp`;
  return remember(`clue_skin_${fileName}`, TTL_SECONDS, () =>
    loadImage(fileName, "Splash art not found", () =>
      cropCentreBase64("splash", fileName),
    ),
  );
}

export async function abilityClueImage(
  champion: ClueSubject,
): Promise<Cached<string>> {
  const abilities = await abilityRepo.findByChampionId(champion.id);
  if (abilities.length === 0) {
    throw new GameError("No abilities found for this champion");
  }
  const chosen = abilityOfDay(abilities, new Date());
  const fileName = `${champion.championKey}_${chosen.key}.webp`;
  return remember(`clue_ability_${fileName}`, TTL_SECONDS, () =>
    loadImage(fileName, "Ability image not found", () =>
      reencodeBase64("abilities", fileName),
    ),
  );
}
