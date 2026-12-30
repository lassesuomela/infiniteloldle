import * as ddragon from "../../../cron/scripts/utils/ddragon";
import type { ItemData } from "../../../cron/scripts/utils/ddragon";
import { compareItems } from "../../../cron/scripts/utils/compareItems";
import * as http from "../../../cron/scripts/utils/http";
import { images } from "../../../cron/scripts/utils/images";
import { saveNewItems } from "../../../cron/scripts/utils/items";
import * as itemRepo from "../../../models/v2/item";

jest.mock("../../../cron/scripts/utils/http");
jest.mock("../../../cron/scripts/utils/images", () => ({
  images: { saveItemIcon: jest.fn() },
}));
jest.mock("../../../models/v2/item");

const getJson = jest.mocked(http.getJson);
const store = jest.mocked(images);
const items = jest.mocked(itemRepo);

const respond = (body: unknown) =>
  getJson.mockImplementation((_url, schema) =>
    Promise.resolve(schema.parse(body)),
  );

const ddragonItem = (name: string, overrides: object = {}) => ({
  name,
  image: { full: `${name}.png` },
  gold: { purchasable: true },
  maps: { "11": true, "12": true },
  ...overrides,
});

const item = (
  itemId: number,
  name: string,
  overrides: Partial<ItemData> = {},
): ItemData => ({
  itemId,
  name,
  iconUrl: `https://x/${itemId}.png`,
  isSold: true,
  upgradeOf: null,
  ...overrides,
});

beforeEach(() => jest.resetAllMocks());

describe("fetchItems", () => {
  const soldAs = async (id: string, overrides: object) => {
    respond({ data: { [id]: ddragonItem("Item", overrides) } });
    return (await ddragon.fetchItems("16.24.1"))[0]?.isSold;
  };

  it("reads id, name and icon", async () => {
    respond({
      data: {
        "3084": ddragonItem("Heartsteel", { image: { full: "3084.png" } }),
      },
    });

    await expect(ddragon.fetchItems("16.24.1")).resolves.toEqual([
      {
        itemId: 3084,
        name: "Heartsteel",
        iconUrl:
          "https://ddragon.leagueoflegends.com/cdn/16.24.1/img/item/3084.png",
        isSold: true,
        upgradeOf: null,
      },
    ]);
  });

  it("reads what an item is upgraded from and trims its name", async () => {
    respond({
      data: { "3042": ddragonItem(" Muramana ", { specialRecipe: 3004 }) },
    });

    expect((await ddragon.fetchItems("16.24.1"))[0]).toMatchObject({
      name: "Muramana",
      upgradeOf: 3004,
    });
  });

  it.each([
    ["another map only", "3084", { maps: { "11": false, "12": true } }],
    ["not purchasable", "3084", { gold: { purchasable: false } }],
    ["hidden from the store", "3084", { inStore: false }],
    ["another mode's copy", "323075", {}],
  ])("does not count an item as sold: %s", async (_name, id, overrides) => {
    await expect(soldAs(id, overrides)).resolves.toBe(false);
  });
});

describe("compareItems", () => {
  it("finds new items by id", () => {
    const heartsteel = item(3084, "Heartsteel");
    expect(
      compareItems(
        [item(1001, "Boots"), heartsteel],
        [{ itemId: 1001, name: "Boots" }],
      ),
    ).toEqual({ missing: [heartsteel], renamed: [], removed: [] });
  });

  it("takes the lowest id of a name sold under several", () => {
    const { missing } = compareItems(
      [item(1107, "Scorchclaw Pup"), item(1101, "Scorchclaw Pup")],
      [],
    );
    expect(missing.map(({ itemId }) => itemId)).toEqual([1101]);
  });

  it("does not add or remove a saved item that got a new id", () => {
    expect(
      compareItems(
        [item(2420, "Seeker's Armguard")],
        [{ itemId: 3191, name: "Seeker's Armguard" }],
      ),
    ).toEqual({ missing: [], renamed: [], removed: [] });
  });

  it("reports a renamed item without adding it again", () => {
    expect(
      compareItems(
        [item(6655, "Luden's Echo")],
        [{ itemId: 6655, name: "Luden's Tempest" }],
      ),
    ).toEqual({
      missing: [],
      renamed: ['6655 "Luden\'s Tempest" is now "Luden\'s Echo"'],
      removed: [],
    });
  });

  it("reports items no longer sold, by id and name", () => {
    expect(
      compareItems(
        [item(6630, "Goredrinker", { isSold: false })],
        [
          { itemId: 6630, name: "Goredrinker" },
          { itemId: 2419, name: "Stopwatch" },
        ],
      ).removed,
    ).toEqual(["6630 Goredrinker", "2419 Stopwatch"]);
  });

  it("keeps an item that a sold one turns into", () => {
    expect(
      compareItems(
        [
          item(3004, "Manamune"),
          item(3042, "Muramana", { isSold: false, upgradeOf: 3004 }),
        ],
        [
          { itemId: 3004, name: "Manamune" },
          { itemId: 3042, name: "Muramana" },
        ],
      ).removed,
    ).toEqual([]);
  });
});

describe("saveNewItems", () => {
  beforeEach(() => {
    getJson.mockImplementation((url, schema) =>
      Promise.resolve(
        schema.parse(
          url.endsWith("versions.json")
            ? ["16.24.1"]
            : {
                data: {
                  "1001": ddragonItem("Boots"),
                  "3084": ddragonItem("Heartsteel"),
                  "3118": ddragonItem("Malignance"),
                },
              },
        ),
      ),
    );
    items.findAll.mockResolvedValue([
      { id: 1, itemId: 1001, name: "Boots" },
      { id: 2, itemId: 6630, name: "Goredrinker" },
    ]);
  });

  it("saves the new items and leaves the removed one alone", async () => {
    await expect(saveNewItems()).resolves.toBe(0);

    expect(items.createMany).toHaveBeenCalledTimes(1);
    expect(items.createMany).toHaveBeenCalledWith([
      { itemId: 3084, name: "Heartsteel" },
      { itemId: 3118, name: "Malignance" },
    ]);
  });

  it("saves no row for an item without an icon and reports it", async () => {
    store.saveItemIcon.mockImplementation(({ itemId }) =>
      itemId === 3084 ? Promise.reject(new Error("403")) : Promise.resolve(),
    );

    await expect(saveNewItems()).resolves.toBe(1);

    expect(items.createMany).toHaveBeenCalledWith([
      { itemId: 3118, name: "Malignance" },
    ]);
  });

  it("writes nothing when all items are saved", async () => {
    items.findAll.mockResolvedValue([
      { id: 1, itemId: 1001, name: "Boots" },
      { id: 2, itemId: 3084, name: "Heartsteel" },
      { id: 3, itemId: 3118, name: "Malignance" },
    ]);

    await expect(saveNewItems()).resolves.toBe(0);

    expect(items.createMany).not.toHaveBeenCalled();
  });
});
