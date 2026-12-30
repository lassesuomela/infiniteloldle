import { z } from "zod";
import { getJson } from "./http";

// Riot's own game client files. Riot doesn't serve them, CommunityDragon mirrors them.
const BASE =
  "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default";
const ASSET_PREFIX = "/lol-game-data/assets";
const SUMMONERS_RIFT = 11;

const POSITIONS: Partial<Record<string, string>> = {
  TOP: "Top",
  JUNGLE: "Jungle",
  MIDDLE: "Middle",
  BOTTOM: "Bottom",
  UTILITY: "Support",
};

const DAMAGE_TYPES: Partial<Record<string, string>> = {
  kPhysical: "Physical",
  kMagic: "Magic",
  kMixed: "Physical,Magic",
};

const summarySchema = z.array(
  z.object({ id: z.number(), roles: z.array(z.string()) }),
);

const runesSchema = z.array(
  z.object({
    championId: z.number(),
    runeRecommendations: z.array(
      z.object({
        position: z.string(),
        mapId: z.number(),
        isDefaultPosition: z.boolean(),
      }),
    ),
  }),
);

const championSchema = z.object({
  tacticalInfo: z.object({ damageType: z.string() }),
  skins: z.array(
    z.object({ id: z.number(), uncenteredSplashPath: z.string().nullish() }),
  ),
});

export type ClientChampion = {
  damageType: string | null;
  /** Splash art by skin number. */
  splashUrls: Map<number, string>;
};

const capitalize = (word: string): string =>
  word.charAt(0).toUpperCase() + word.slice(1);

/** Classes ("Mage", "Assassin") by numeric champion key. */
export async function fetchRoles(): Promise<Map<number, string[]>> {
  const summary = await getJson(
    `${BASE}/v1/champion-summary.json`,
    summarySchema,
  );
  return new Map(summary.map(({ id, roles }) => [id, roles.map(capitalize)]));
}

/** The positions Riot recommends runes for, by numeric champion key. */
export async function fetchPositions(): Promise<Map<number, string[]>> {
  const champions = await getJson(
    `${BASE}/v1/champion-rune-recommendations.json`,
    runesSchema,
  );
  return new Map(
    champions.map(({ championId, runeRecommendations }) => {
      const positions = runeRecommendations
        .filter(({ mapId }) => mapId === SUMMONERS_RIFT)
        .sort(
          (a, b) => Number(b.isDefaultPosition) - Number(a.isDefaultPosition),
        )
        .flatMap(({ position }) => POSITIONS[position] ?? []);
      return [championId, [...new Set(positions)]];
    }),
  );
}

export async function fetchClientChampion(
  championKey: number,
): Promise<ClientChampion> {
  const { tacticalInfo, skins } = await getJson(
    `${BASE}/v1/champions/${championKey}.json`,
    championSchema,
  );
  return {
    damageType: DAMAGE_TYPES[tacticalInfo.damageType] ?? null,
    splashUrls: new Map(
      skins.flatMap(({ id, uncenteredSplashPath }) =>
        uncenteredSplashPath?.startsWith(ASSET_PREFIX)
          ? [
              [
                id % 1000,
                BASE +
                  uncenteredSplashPath.slice(ASSET_PREFIX.length).toLowerCase(),
              ] as const,
            ]
          : [],
      ),
    ),
  };
}
