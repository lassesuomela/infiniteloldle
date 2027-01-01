import type { ItemData } from "./ddragon";

type SavedItem = { itemId: number; name: string };

/**
 * Compares the saved items with DDragon. Names are unique in the database, so
 * an item sold under several ids, or saved under an old one, counts once.
 */
export function compareItems(
  upstream: ItemData[],
  saved: SavedItem[],
): { missing: ItemData[]; renamed: string[]; removed: string[] } {
  const sold = upstream
    .filter(({ isSold }) => isSold)
    .sort((a, b) => a.itemId - b.itemId);
  const soldById = new Map(sold.map((item) => [item.itemId, item]));
  const soldNames = new Set(sold.map(({ name }) => name.toLowerCase()));
  const upgradeOf = new Map(
    upstream.map((item) => [item.itemId, item.upgradeOf]),
  );

  const savedIds = new Set(saved.map(({ itemId }) => itemId));
  const takenNames = new Set(saved.map(({ name }) => name.toLowerCase()));
  const missing: ItemData[] = [];
  for (const item of sold) {
    const name = item.name.toLowerCase();
    if (savedIds.has(item.itemId) || takenNames.has(name)) continue;
    takenNames.add(name);
    missing.push(item);
  }

  const renamed = saved.flatMap(({ itemId, name }) => {
    const now = soldById.get(itemId)?.name;
    return now === undefined || now === name
      ? []
      : [`${itemId} "${name}" is now "${now}"`];
  });

  const removed = saved
    .filter(
      ({ itemId, name }) =>
        !soldById.has(itemId) &&
        !soldById.has(upgradeOf.get(itemId) ?? 0) &&
        !soldNames.has(name.toLowerCase()),
    )
    .map(({ itemId, name }) => `${itemId} ${name}`);

  return { missing, renamed, removed };
}
