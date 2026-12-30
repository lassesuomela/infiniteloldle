import { z } from "zod";
import { genderFromBiography } from "./gender";
import { getJson } from "./http";

const BASE = "https://universe-meeps.leagueoflegends.com/v1/en_us";

const SLUGS: Partial<Record<string, string>> = { Renata: "renataglasc" };

const searchSchema = z.object({
  factions: z.array(z.object({ slug: z.string(), name: z.string() })),
  champions: z.array(
    z.object({
      slug: z.string(),
      "associated-faction-slug": z.string().nullish(),
      "release-date": z.string().nullish(),
    }),
  ),
});

const championSchema = z.object({
  champion: z.object({
    biography: z.object({ full: z.string(), short: z.string() }),
  }),
});

export type Origin = { region: string | null; released: string | null };

export const universeSlug = (championId: string): string =>
  SLUGS[championId] ?? championId.toLowerCase();

/** Region and release year by Universe slug. */
export async function fetchRegionsAndReleases(): Promise<Map<string, Origin>> {
  const { factions, champions } = await getJson(
    `${BASE}/search/index.json`,
    searchSchema,
  );
  const regions = new Map(factions.map(({ slug, name }) => [slug, name]));
  regions.set("unaffiliated", "Runeterra");

  return new Map(
    champions.map((champion) => [
      champion.slug,
      {
        region: regions.get(champion["associated-faction-slug"] ?? "") ?? null,
        released: champion["release-date"]?.slice(0, 4) || null,
      },
    ]),
  );
}

export async function fetchGender(championId: string): Promise<number> {
  const { champion } = await getJson(
    `${BASE}/champions/${universeSlug(championId)}/index.json`,
    championSchema,
  );
  return genderFromBiography(champion.biography);
}
