import { saveNewChampions } from "../../../cron/scripts/utils/champions";
import * as clientData from "../../../cron/scripts/utils/clientData";
import * as ddragon from "../../../cron/scripts/utils/ddragon";
import { images } from "../../../cron/scripts/utils/images";
import * as universe from "../../../cron/scripts/utils/universe";
import * as championRepo from "../../../models/v2/champion";
import * as patchRepo from "../../../models/v2/patch";
import { championData } from "./fixtures";

jest.mock("../../../cron/scripts/utils/clientData");
jest.mock("../../../cron/scripts/utils/ddragon");
jest.mock("../../../cron/scripts/utils/images", () => ({
  images: {
    saveIcon: jest.fn(),
    saveSplash: jest.fn(),
    saveAbilityIcon: jest.fn(),
  },
}));
jest.mock("../../../cron/scripts/utils/universe", () => ({
  ...jest.requireActual("../../../cron/scripts/utils/universe"),
  fetchGender: jest.fn(),
  fetchRegionsAndReleases: jest.fn(),
}));
jest.mock("../../../models/v2/champion");
jest.mock("../../../models/v2/patch");

const champions = jest.mocked(championRepo);
const patches = jest.mocked(patchRepo);
const store = jest.mocked(images);

describe("saveNewChampions", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(ddragon.fetchLatestPatch).mockResolvedValue("16.24.1");
    jest
      .mocked(ddragon.fetchChampions)
      .mockResolvedValue([
        championData({ id: "Ahri", key: 103 }),
        championData(),
      ]);
    jest
      .mocked(clientData.fetchRoles)
      .mockResolvedValue(new Map([[805, ["Assassin", "Mage"]]]));
    jest
      .mocked(clientData.fetchPositions)
      .mockResolvedValue(new Map([[805, ["Middle", "Jungle"]]]));
    jest
      .mocked(clientData.fetchClientChampion)
      .mockResolvedValue({ damageType: "Magic", splashUrls: new Map() });
    jest
      .mocked(universe.fetchRegionsAndReleases)
      .mockResolvedValue(
        new Map([["locke", { region: "Demacia", released: "2026" }]]),
      );
    jest.mocked(universe.fetchGender).mockResolvedValue(1);
    champions.findAllNamesAndKeys.mockResolvedValue([
      { name: "Ahri", championKey: "ahri" },
    ]);
  });

  it("saves only the missing champion, with every field", async () => {
    await expect(saveNewChampions()).resolves.toBe(0);

    expect(champions.create).toHaveBeenCalledTimes(1);
    expect(champions.create).toHaveBeenCalledWith({
      championKey: "Locke",
      name: "Locke",
      title: "the Ashen Exorcist",
      resource: "Mana",
      rangeType: "Melee",
      gender: 1,
      position: "Middle,Jungle",
      genre: "Assassin,Mage",
      damageType: "Magic",
      region: "Demacia",
      released: "2026",
      skins: [
        { key: "0", name: "default" },
        { key: "1", name: "High Noon Locke" },
      ],
      abilities: ["P", "Q", "W", "E", "R"].map((key) => ({
        key,
        name: `Ability ${key}`,
      })),
    });
    expect(patches.record).toHaveBeenCalledWith("16.24.1");
  });

  it("records the patch and skips the other sources with nothing new", async () => {
    champions.findAllNamesAndKeys.mockResolvedValue([
      { name: "Ahri", championKey: "Ahri" },
      { name: "Locke", championKey: "Locke" },
    ]);

    await expect(saveNewChampions()).resolves.toBe(0);

    expect(champions.create).not.toHaveBeenCalled();
    expect(clientData.fetchRoles).not.toHaveBeenCalled();
    expect(patches.record).toHaveBeenCalledWith("16.24.1");
  });

  it.each([
    [
      "roles",
      () => jest.mocked(clientData.fetchRoles).mockResolvedValue(new Map()),
    ],
    [
      "positions",
      () => jest.mocked(clientData.fetchPositions).mockResolvedValue(new Map()),
    ],
    [
      "region",
      () =>
        jest
          .mocked(universe.fetchRegionsAndReleases)
          .mockResolvedValue(new Map()),
    ],
    [
      "damage type",
      () =>
        jest
          .mocked(clientData.fetchClientChampion)
          .mockResolvedValue({ damageType: null, splashUrls: new Map() }),
    ],
    ["icon", () => store.saveIcon.mockRejectedValue(new Error("403"))],
    [
      "ability icon",
      () => store.saveAbilityIcon.mockRejectedValue(new Error("403")),
    ],
    ["any splash", () => store.saveSplash.mockRejectedValue(new Error("403"))],
  ])(
    "saves neither champion nor patch without its %s",
    async (_name, breakIt) => {
      breakIt();

      await expect(saveNewChampions()).resolves.toBe(1);

      expect(champions.create).not.toHaveBeenCalled();
      expect(patches.record).not.toHaveBeenCalled();
    },
  );

  it("still saves the other new champions when one is incomplete", async () => {
    champions.findAllNamesAndKeys.mockResolvedValue([]);

    await expect(saveNewChampions()).resolves.toBe(1);

    expect(champions.create).toHaveBeenCalledTimes(1);
    expect(champions.create.mock.calls[0]?.[0].championKey).toBe("Locke");
  });

  it("leaves a skin without a splash for saveNewSkins", async () => {
    store.saveSplash.mockImplementation((_champion, num) =>
      num === 1 ? Promise.reject(new Error("403")) : Promise.resolve(),
    );

    await expect(saveNewChampions()).resolves.toBe(0);

    expect(champions.create.mock.calls[0]?.[0].skins).toEqual([
      { key: "0", name: "default" },
    ]);
  });
});
