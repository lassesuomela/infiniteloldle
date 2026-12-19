import { logger } from "../configs/logger";
import * as itemRepo from "../models/v2/item";
import * as oldItemRepo from "../models/v2/oldItem";
import * as userV2 from "../models/v2/user";
import { GameError, NotFoundError } from "./errors";
import { readBase64 } from "./images";
import { remember, type Cached } from "./responseCache";

const NOT_FOUND = "Item was not found for that token";

export async function getCurrentItemId(token: string): Promise<number> {
  const user = await userV2.findByToken(token);
  const item = user?.currentItemId
    ? await itemRepo.findByItemId(user.currentItemId)
    : null;
  if (!item) throw new GameError(NOT_FOUND);
  return item.itemId;
}

export async function getCurrentOldItemSprite(
  token: string,
): Promise<Cached<string>> {
  const user = await userV2.findByToken(token);
  const item = user?.currentOldItemId
    ? await oldItemRepo.findById(user.currentOldItemId)
    : null;
  if (!item) throw new GameError(NOT_FOUND);

  const imageName = `${item.old_item_key}.webp`;
  return remember(imageName, 3600 * 6, async () => {
    try {
      return await readBase64("oldItems", imageName);
    } catch (error) {
      logger.error({ err: error, imageName }, "Old item image is missing");
      throw new NotFoundError("File not found");
    }
  });
}
