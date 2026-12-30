import {
  fetchClientChampion,
  fetchPositions,
  fetchRoles,
} from "../../../cron/scripts/utils/clientData";
import {
  fetchChampions,
  fetchLatestPatch,
  splashUrl,
} from "../../../cron/scripts/utils/ddragon";
import * as http from "../../../cron/scripts/utils/http";
import {
  fetchGender,
  fetchRegionsAndReleases,
  universeSlug,
} from "../../../cron/scripts/utils/universe";

jest.mock("../../../cron/scripts/utils/http");

const getJson = jest.mocked(http.getJson);

/** Answers with `body` after running it through the schema the caller passed. */
const respond = (body: unknown) =>
  getJson.mockImplementation((_url, schema) =>
    Promise.resolve(schema.parse(body)),
  );

const ddragonChampion = (overrides: object = {}) => ({
  id: "Locke",
  key: "805",
  name: "Locke",
  title: "the Ashen Exorcist",
  partype: "Mana",
  image: { full: "Locke.png" },
  stats: { attackrange: 125 },
  passive: { name: "Silver Stake", image: { full: "Locke_Passive.png" } },
  spells: ["Q", "W", "E", "R"].map((key) => ({
    name: `Spell ${key}`,
    image: { full: `Locke${key}.png` },
  })),
  skins: [
    { num: 0, name: "default" },
    { num: 1, name: "High Noon Locke" },
    { num: 2, name: "High Noon Locke (Ruby)", parentSkin: 1 },
  ],
  ...overrides,
});

const fetchOne = async (overrides?: object) => {
  respond({ data: { Locke: ddragonChampion(overrides) } });
  return (await fetchChampions("16.24.1"))[0];
};

beforeEach(() => getJson.mockReset());

describe("ddragon", () => {
  it("takes the newest patch", async () => {
    respond(["16.24.1", "16.23.1"]);
    await expect(fetchLatestPatch()).resolves.toBe("16.24.1");
  });

  it("rejects an empty patch list", async () => {
    respond([]);
    await expect(fetchLatestPatch()).rejects.toThrow();
  });

  it("leaves chromas out of the skins", async () => {
    expect((await fetchOne())?.skins).toEqual([
      { num: 0, name: "default" },
      { num: 1, name: "High Noon Locke" },
    ]);
  });

  it("reads the passive and the four spells as P, Q, W, E, R", async () => {
    const champion = await fetchOne();

    expect(champion?.abilities.map(({ key, name }) => [key, name])).toEqual([
      ["P", "Silver Stake"],
      ["Q", "Spell Q"],
      ["W", "Spell W"],
      ["E", "Spell E"],
      ["R", "Spell R"],
    ]);
    expect(champion?.abilities[0]?.iconUrl).toBe(
      "https://ddragon.leagueoflegends.com/cdn/16.24.1/img/passive/Locke_Passive.png",
    );
    expect(champion?.abilities[1]?.iconUrl).toBe(
      "https://ddragon.leagueoflegends.com/cdn/16.24.1/img/spell/LockeQ.png",
    );
  });

  it("rejects a champion without four spells", async () => {
    await expect(fetchOne({ spells: [] })).rejects.toThrow();
  });

  it.each([
    ["Mana", "Mana"],
    ["None", "Manaless"],
    ["", "Manaless"],
    ["Blood Well", "Blood Well"],
  ])("maps the resource %p to %s", async (partype, resource) => {
    expect((await fetchOne({ partype }))?.resource).toBe(resource);
  });

  it.each([
    [325, "Melee"],
    [350, "Ranged"],
  ])("calls range %i %s", async (attackrange, rangeType) => {
    expect((await fetchOne({ stats: { attackrange } }))?.rangeType).toBe(
      rangeType,
    );
  });

  it("builds splash urls", () => {
    expect(splashUrl("Ahri", 1)).toBe(
      "https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Ahri_1.jpg",
    );
  });
});

describe("universe", () => {
  const search = {
    factions: [{ slug: "demacia", name: "Demacia" }],
    champions: [
      {
        slug: "locke",
        "associated-faction-slug": "demacia",
        "release-date": "2026-06-23T17:00:00.000Z",
      },
      {
        slug: "zaahen",
        "associated-faction-slug": "unaffiliated",
        "release-date": "2025-11-19T18:00:00.000Z",
      },
      {
        slug: "new",
        "associated-faction-slug": "atlantis",
        "release-date": null,
      },
    ],
  };

  it("uses the slug Renata has there", () => {
    expect(universeSlug("Renata")).toBe("renataglasc");
    expect(universeSlug("KSante")).toBe("ksante");
  });

  it("reads region and release year, with Runeterra for no faction", async () => {
    respond(search);
    const champions = await fetchRegionsAndReleases();

    expect(champions.get("locke")).toEqual({
      region: "Demacia",
      released: "2026",
    });
    expect(champions.get("zaahen")).toEqual({
      region: "Runeterra",
      released: "2025",
    });
  });

  it("leaves an unknown faction and a missing date empty", async () => {
    respond(search);
    expect((await fetchRegionsAndReleases()).get("new")).toEqual({
      region: null,
      released: null,
    });
  });

  it("reads the gender from the biography of the champion's slug", async () => {
    respond({ champion: { biography: { full: "She ran.", short: "Her" } } });

    await expect(fetchGender("Renata")).resolves.toBe(2);
    expect(getJson.mock.calls[0]?.[0]).toContain("/champions/renataglasc/");
  });
});

describe("client data", () => {
  it("maps capitalised roles by numeric id", async () => {
    respond([{ id: 805, roles: ["assassin", "mage"] }]);
    expect((await fetchRoles()).get(805)).toEqual(["Assassin", "Mage"]);
  });

  it("lists Summoner's Rift positions once, the default one first", async () => {
    const at = (
      position: string,
      mapId: number,
      isDefaultPosition = false,
    ) => ({
      position,
      mapId,
      isDefaultPosition,
    });
    respond([
      {
        championId: 805,
        runeRecommendations: [
          at("NONE", 12, true),
          at("BOTTOM", 21),
          at("JUNGLE", 11),
          at("JUNGLE", 11),
          at("MIDDLE", 11, true),
          at("UTILITY", 11),
        ],
      },
    ]);
    expect((await fetchPositions()).get(805)).toEqual([
      "Middle",
      "Jungle",
      "Support",
    ]);
  });

  it.each([
    ["kPhysical", "Physical"],
    ["kMagic", "Magic"],
    ["kMixed", "Physical,Magic"],
    ["kSomethingNew", null],
  ])("maps the damage type %s to %s", async (damageType, expected) => {
    respond({ tacticalInfo: { damageType }, skins: [] });
    expect((await fetchClientChampion(805)).damageType).toBe(expected);
  });

  it("turns client splash paths into urls by skin number", async () => {
    respond({
      tacticalInfo: { damageType: "kMagic" },
      skins: [
        {
          id: 9046,
          uncenteredSplashPath:
            "/lol-game-data/assets/ASSETS/Characters/Fiddlesticks/Skins/Skin46/Images/fiddlesticks_splash_uncentered_46.jpg",
        },
      ],
    });
    expect((await fetchClientChampion(9)).splashUrls.get(46)).toBe(
      "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/assets/characters/fiddlesticks/skins/skin46/images/fiddlesticks_splash_uncentered_46.jpg",
    );
  });
});
