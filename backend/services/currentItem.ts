import { logger } from "../configs/logger";
import * as itemRepo from "../models/v2/item";
import * as oldItemRepo from "../models/v2/oldItem";
import * as userV2 from "../models/v2/user";
import { GameError, NotFoundError } from "./errors";
import { readBase64, type ImageKind } from "./images";
import { remember, type Cached } from "./responseCache";

const NOT_FOUND = "Item was not found for that token";

const sprite = (
  kind: ImageKind,
  imageName: string,
  missingMessage: string,
): Promise<Cached<string>> =>
  remember(imageName, 3600 * 6, async () => {
    try {
      return await readBase64(kind, imageName);
    } catch (error) {
      logger.error({ err: error, imageName }, missingMessage);
      throw new NotFoundError("File not found");
    }
  });

// The item id names the answer, so only the picture may leave the server.
export async function getCurrentItemSprite(
  token: string,
): Promise<Cached<string>> {
  const user = await userV2.findByToken(token);
  const item = user?.currentItemId
    ? await itemRepo.findByItemId(user.currentItemId)
    : null;
  if (!item) throw new GameError(NOT_FOUND);
  return sprite("items", `${item.itemId}.webp`, "Item image is missing");
}

export async function getCurrentOldItemSprite(
  token: string,
): Promise<Cached<string>> {
  const user = await userV2.findByToken(token);
  const item = user?.currentOldItemId
    ? await oldItemRepo.findById(user.currentOldItemId)
    : null;
  if (!item) throw new GameError(NOT_FOUND);
  return sprite(
    "oldItems",
    `${item.old_item_key}.webp`,
    "Old item image is missing",
  );
}
