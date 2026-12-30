import { logger } from "../../../configs/logger";
import * as itemRepo from "../../../models/v2/item";
import { compareItems } from "./compareItems";
import { fetchItems, fetchLatestPatch } from "./ddragon";
import { images } from "./images";
import { saveAll } from "./saveAll";

/**
 * Adds missing items. Returns how many had no usable icon. Items that are no
 * longer sold are only logged: deleting one deletes who solved it.
 */
export async function saveNewItems(): Promise<number> {
  const [upstream, savedItems] = await Promise.all([
    fetchLatestPatch().then(fetchItems),
    itemRepo.findAll(),
  ]);
  const { missing, removed } = compareItems(upstream, savedItems);
  if (removed.length > 0) logger.info({ items: removed }, "No longer sold");
  if (missing.length === 0) return 0;

  const saved = await saveAll(
    missing,
    ({ itemId, name }) => ({ itemId, name }),
    (item) => images.saveItemIcon(item),
  );
  if (saved.length > 0) {
    await itemRepo.createMany(
      saved.map(({ itemId, name }) => ({ itemId, name })),
    );
    logger.info({ items: saved.map(({ name }) => name) }, "Saved items");
  }
  return missing.length - saved.length;
}
