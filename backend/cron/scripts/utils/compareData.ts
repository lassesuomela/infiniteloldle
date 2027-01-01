import type { champions } from "../../../generated/prisma";
import type { ChampionData } from "./ddragon";

type Named = { key: string; name: string };

export type SavedChampion = champions & { skins: Named[]; abilities: Named[] };

const REQUIRED = [
  "name",
  "title",
  "resource",
  "gender",
  "rangeType",
  "position",
  "region",
  "released",
  "genre",
  "damageType",
] as const;

const simplify = (name: string): string =>
  name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

// DDragon names both forms of a two-part ability ("Javelin Toss / Takedown"),
// the database may hold only one of them.
export const isSameName = (saved: string, upstream: string): boolean =>
  [upstream, ...upstream.split(/[/|]/)].some(
    (name) => simplify(name) === simplify(saved),
  );

/**
 * Compares the database with DDragon. `missing` breaks the game or leaves
 * something out; `outdated` is text Riot has changed since it was saved.
 */
export function compareData(
  upstream: ChampionData[],
  saved: SavedChampion[],
): { missing: string[]; outdated: string[] } {
  const byKey = new Map(
    saved.map((champion) => [champion.championKey?.toLowerCase(), champion]),
  );
  const missing: string[] = [];
  const outdated: string[] = [];

  for (const champion of upstream) {
    const { id } = champion;
    const row = byKey.get(id.toLowerCase());
    if (!row) {
      missing.push(`champion ${id}`);
      continue;
    }

    const compareText = (label: string, was: string | null, now: string) => {
      if (was && !isSameName(was, now)) {
        outdated.push(`${id} ${label} "${was}" is now "${now}"`);
      }
    };
    const compareNamed = (kind: string, rows: Named[], expected: Named[]) => {
      const names = new Map(rows.map(({ key, name }) => [key, name]));
      for (const { key, name } of expected) {
        const savedName = names.get(key);
        if (savedName === undefined) {
          missing.push(`${id} ${kind} ${key} (${name})`);
        } else {
          compareText(`${kind} ${key}`, savedName, name);
        }
      }
    };

    compareText("name", row.name, champion.name);
    compareText("title", row.title, champion.title);
    compareNamed(
      "skin",
      row.skins,
      champion.skins.map(({ num, name }) => ({ key: String(num), name })),
    );
    compareNamed("ability", row.abilities, champion.abilities);

    for (const field of REQUIRED) {
      if (row[field] === null || row[field] === "") {
        missing.push(`${id} ${field} is empty`);
      }
    }
    if (row.skinCount !== row.skins.length) {
      missing.push(
        `${id} skinCount is ${row.skinCount}, has ${row.skins.length}`,
      );
    }
  }
  return { missing, outdated };
}
