/** Database ids by lower-case DDragon id. */
export const championIds = (
  champions: { id: number; championKey: string | null }[],
): Map<string, number> =>
  new Map(
    champions.flatMap(({ id, championKey }) =>
      championKey === null ? [] : [[championKey.toLowerCase(), id] as const],
    ),
  );

/** The skin or ability keys each champion already has. */
export const keysByChampion = (
  rows: { championId: number; key: string }[],
): Map<number, Set<string>> => {
  const keys = new Map<number, Set<string>>();
  for (const { championId, key } of rows) {
    const saved = keys.get(championId) ?? new Set();
    keys.set(championId, saved.add(key));
  }
  return keys;
};
