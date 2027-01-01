import pLimit from "p-limit";
import { logger } from "../../../configs/logger";

const DOWNLOADS_AT_ONCE = 6;

/**
 * Runs `save` for every item, a few at a time. Returns the items that worked,
 * in order, and logs the others, so that no row is written without its picture.
 */
export async function saveAll<T>(
  items: T[],
  describe: (item: T) => object,
  save: (item: T) => Promise<void>,
): Promise<T[]> {
  const limit = pLimit(DOWNLOADS_AT_ONCE);
  const saved = await Promise.all(
    items.map((item) =>
      limit(async () => {
        try {
          await save(item);
          return [item];
        } catch (err) {
          logger.error({ err, ...describe(item) }, "Failed to save a picture");
          return [];
        }
      }),
    ),
  );
  return saved.flat();
}
