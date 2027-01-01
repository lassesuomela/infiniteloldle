import * as ddragon from "../../../cron/scripts/utils/ddragon";
import type { ChampionData } from "../../../cron/scripts/utils/ddragon";
import { images, type Picture } from "../../../cron/scripts/utils/images";
import { updateReworks } from "../../../cron/scripts/utils/reworks";
import { logger } from "../../../configs/logger";
import * as championRepo from "../../../models/v2/champion";
import { championFixture } from "../../helpers/fixtures";
import { championData } from "./fixtures";

jest.mock("../../../cron/scripts/utils/ddragon");
jest.mock("../../../cron/scripts/utils/images", () => ({
  images: {
    fetchIcon: jest.fn(),
    fetchSplash: jest.fn(),
    fetchAbilityIcon: jest.fn(),
    hasChanged: jest.fn(),
    write: jest.fn(),
  },
}));
jest.mock("../../../models/v2/champion");

const store = jest.mocked(images);
const repo = jest.mocked(championRepo);

const picture = (folder: Picture["folder"], name: string): Picture => ({
  folder,
  name,
  webp: Buffer.from(name),
});

const saved = (upstream = championData(), id = 7) => ({
  ...championFixture({
    id,
    championKey: upstream.id,
    name: upstream.name,
    title: upstream.title,
    resource: upstream.resource,
    rangeType: upstream.rangeType,
  }),
  skins: upstream.skins.map(({ num, name }) => ({ key: String(num), name })),
  abilities: upstream.abilities.map(({ key, name }) => ({ key, name })),
});

const upstreamIs = (...champions: ChampionData[]) =>
  jest.mocked(ddragon.fetchChampions).mockResolvedValue(champions);
const savedIs = (...champions: ReturnType<typeof saved>[]) =>
  repo.findAllWithSkinsAndAbilities.mockResolvedValue(champions);
const newPictures = (...names: string[]) =>
  store.hasChanged.mockImplementation(({ name }) =>
    Promise.resolve(names.includes(name)),
  );

const reported = () =>
  jest
    .mocked(logger.info)
    .mock.calls.filter(([, message]) => message === "Reworked")
    .map(([fields]) => fields);

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(logger, "info").mockImplementation(() => undefined);
  jest.spyOn(logger, "error").mockImplementation(() => undefined);
  jest.mocked(ddragon.fetchLatestPatch).mockResolvedValue("16.24.1");
  upstreamIs(championData());
  savedIs(saved());
  store.hasChanged.mockResolvedValue(false);
  store.fetchIcon.mockImplementation(({ id }) =>
    Promise.resolve([picture("icons", id), picture("smallIcons", id)]),
  );
  store.fetchSplash.mockImplementation(({ id }, num) =>
    Promise.resolve([picture("splash", `${id}_${num}`)]),
  );
  store.fetchAbilityIcon.mockImplementation((id, { key }) =>
    Promise.resolve([picture("abilities", `${id}_${key}`)]),
  );
});
afterEach(() => jest.restoreAllMocks());

const expectNothingWritten = () => {
  expect(repo.updateTexts).not.toHaveBeenCalled();
  expect(store.write).not.toHaveBeenCalled();
};

describe("finding reworks", () => {
  it("reports nothing for an unchanged champion", async () => {
    await expect(updateReworks({ apply: true })).resolves.toBe(0);

    expect(reported()).toEqual([]);
    expectNothingWritten();
  });

  it("finds a new base splash and writes nothing in a dry run", async () => {
    newPictures("Locke_0");

    await expect(updateReworks({ apply: false })).resolves.toBe(0);

    expect(reported()).toEqual([
      { champion: "Locke", changes: ["new base splash"], checkByHand: [] },
    ]);
    expectNothingWritten();
  });

  it("does not count one or two changed abilities", async () => {
    newPictures("Locke_P", "Locke_Q");

    await updateReworks({ apply: true });

    expect(reported()).toEqual([]);
    expectNothingWritten();
  });

  it("counts three abilities with a new name or icon, each once", async () => {
    const before = saved();
    before.abilities[1] = { key: "Q", name: "Old Q" };
    before.abilities[2] = { key: "W", name: "Old W" };
    savedIs(before);
    newPictures("Locke_Q");
    await updateReworks({ apply: false });
    expect(reported()).toEqual([]);

    newPictures("Locke_Q", "Locke_E");
    await updateReworks({ apply: false });
    expect(reported()).toEqual([
      {
        champion: "Locke",
        changes: [
          'ability Q "Old Q" is now "Ability Q"',
          'ability W "Old W" is now "Ability W"',
          "new ability icons: Q, E",
        ],
        checkByHand: [],
      },
    ]);
  });

  it("lists new names, and stats that may have been set by hand", async () => {
    const before = saved();
    before.title = "the Old One";
    before.skins[1] = { key: "1", name: "Old Skin" };
    before.resource = "Fury";
    before.rangeType = "Melee,Ranged";
    savedIs(before);
    newPictures("Locke_0");

    await updateReworks({ apply: false });

    expect(reported()).toEqual([
      {
        champion: "Locke",
        changes: [
          "new base splash",
          'title "the Old One" is now "the Ashen Exorcist"',
          'skin 1 "Old Skin" is now "High Noon Locke"',
        ],
        checkByHand: [
          'resource is "Fury", DDragon has "Mana"',
          'rangeType is "Melee,Ranged", DDragon has "Melee"',
        ],
      },
    ]);
  });

  it("leaves a champion that isn't saved to the import", async () => {
    savedIs();

    await expect(updateReworks({ apply: true })).resolves.toBe(0);

    expect(store.fetchSplash).not.toHaveBeenCalled();
  });

  it("counts a champion it could not compare as failed", async () => {
    store.fetchSplash.mockRejectedValue(new Error("status 403"));

    await expect(updateReworks({ apply: false })).resolves.toBe(1);
  });
});

describe("applying", () => {
  it("saves the new names, then the pictures with the base splash last", async () => {
    const before = saved();
    before.title = "the Old One";
    before.abilities[1] = { key: "Q", name: "Old Q" };
    before.skins[1] = { key: "1", name: "Old Skin" };
    savedIs(before);
    newPictures("Locke_0");
    const order: string[] = [];
    repo.updateTexts.mockImplementation(async () => void order.push("row"));
    store.write.mockImplementation(async () => void order.push("pictures"));

    await expect(updateReworks({ apply: true })).resolves.toBe(0);

    expect(order).toEqual(["row", "pictures"]);
    expect(repo.updateTexts).toHaveBeenCalledWith(7, {
      title: "the Ashen Exorcist",
      abilities: [{ key: "Q", name: "Ability Q" }],
      skins: [{ key: "1", name: "High Noon Locke" }],
    });
    expect(store.write.mock.calls[0]?.[0].map(({ name }) => name)).toEqual([
      "Locke",
      "Locke",
      "Locke_1",
      "Locke_P",
      "Locke_Q",
      "Locke_W",
      "Locke_E",
      "Locke_R",
      "Locke_0",
    ]);
  });

  it("leaves skins and abilities without a row to the import", async () => {
    const before = saved();
    before.skins.pop();
    before.abilities.pop();
    savedIs(before);
    newPictures("Locke_0");

    await updateReworks({ apply: true });

    expect(repo.updateTexts).toHaveBeenCalledWith(7, {
      abilities: [],
      skins: [],
    });
    const names = store.write.mock.calls[0]?.[0].map(({ name }) => name);
    expect(names).not.toContain("Locke_1");
    expect(names).not.toContain("Locke_R");
  });

  it("changes nothing when a picture is missing, and goes on with the others", async () => {
    const other = championData({ id: "Vex", name: "Vex" });
    upstreamIs(championData(), other);
    savedIs(saved(), saved(other, 8));
    newPictures("Locke_0", "Vex_0");
    store.fetchSplash.mockImplementation(({ id }, num) =>
      id === "Locke" && num === 1
        ? Promise.reject(new Error("status 403"))
        : Promise.resolve([picture("splash", `${id}_${num}`)]),
    );

    await expect(updateReworks({ apply: true })).resolves.toBe(1);

    expect(repo.updateTexts.mock.calls.map(([id]) => id)).toEqual([8]);
    expect(store.write).toHaveBeenCalledTimes(1);
  });
});
