import type { RoundAsset } from "../../services/modes/types";
import * as ability from "../../models/v2/ability";
import * as championV2 from "../../models/v2/champion";
import * as itemV2 from "../../models/v2/item";
import * as oldItemV2 from "../../models/v2/oldItem";
import * as skin from "../../models/v2/skin";
import { readImage } from "../../services/images";
import { abilityMode } from "../../services/modes/ability";
import { championMode } from "../../services/modes/champion";
import { itemMode } from "../../services/modes/item";
import { oldItemMode } from "../../services/modes/oldItem";
import { splashMode } from "../../services/modes/splash";
import { championFixture } from "../helpers/fixtures";

jest.mock("../../models/v2/ability");
jest.mock("../../models/v2/champion");
jest.mock("../../models/v2/item");
jest.mock("../../models/v2/oldItem");
jest.mock("../../models/v2/skin");
jest.mock("../../services/images");
jest.mock("../../cache/cache");

const champs = jest.mocked(championV2);
const images = jest.mocked(readImage);

const ahri = championFixture();
const garen = championFixture({ id: 2, name: "Garen", championKey: "Garen" });

beforeEach(() => {
  jest.resetAllMocks();
  images.mockImplementation(async (kind, file) =>
    Buffer.from(`${kind}/${file}`),
  );
  champs.findById.mockResolvedValue(ahri);
  champs.findByName.mockImplementation(async (name) =>
    name === "Ahri" ? ahri : name === "Garen" ? garen : null,
  );
});

async function expectImage(asset: RoundAsset | undefined, name: string) {
  if (asset?.kind !== "image") throw new Error("Not an image");
  expect(asset.name).toBe(name);
  await expect(asset.read()).resolves.toEqual(Buffer.from(name));
}

describe("champion target", () => {
  it("describes the answer and has no image", async () => {
    const target = await championMode.loadTarget(1);

    expect(target?.answer).toEqual({
      name: "Ahri",
      key: "Ahri",
      title: "the Nine-Tailed Fox",
    });
    await expect(target?.asset()).resolves.toEqual({ kind: "none" });
    expect(champs.findById).toHaveBeenCalledWith(1);
  });

  it("evaluates guesses against that target", async () => {
    const target = await championMode.loadTarget(1);

    await expect(target?.evaluate("Ahri")).resolves.toMatchObject({
      isCorrect: true,
    });
    await expect(target?.evaluate("Garen")).resolves.toMatchObject({
      isCorrect: false,
    });
    await expect(target?.evaluate("Nobody")).resolves.toBeNull();
  });

  describe("with a simplified resource", () => {
    const energy = championFixture({
      id: 3,
      name: "Zed",
      championKey: "Zed",
      resource: "Energy",
    });
    const fury = championFixture({
      id: 4,
      name: "Shyvana",
      championKey: "Shyvana",
      resource: "Fury",
    });

    const describeResource = async (
      guess: string,
      rules?: { simpleResource: boolean },
    ) => {
      const target = await championMode.loadTarget(4);
      const result = await target?.evaluate(guess, rules);
      const [shown, compared] = result?.feedback().properties ?? [];
      return { resource: shown?.resource, same: compared?.sameResource };
    };

    beforeEach(() => {
      champs.findById.mockResolvedValue(fury);
      champs.findByName.mockImplementation(async (name) =>
        name === "Ahri" ? ahri : name === "Zed" ? energy : fury,
      );
    });

    it("says Mana or Manaless and still compares the real resources", async () => {
      await expect(
        describeResource("Ahri", { simpleResource: true }),
      ).resolves.toEqual({ resource: "Mana", same: false });
      await expect(
        describeResource("Zed", { simpleResource: true }),
      ).resolves.toEqual({ resource: "Manaless", same: false });
      await expect(
        describeResource("Shyvana", { simpleResource: true }),
      ).resolves.toEqual({ resource: "Manaless", same: true });
    });

    it("shows the real resource without it", async () => {
      await expect(describeResource("Zed")).resolves.toEqual({
        resource: "Energy",
        same: false,
      });
      await expect(
        describeResource("Zed", { simpleResource: false }),
      ).resolves.toEqual({ resource: "Energy", same: false });
    });
  });

  it("is null for a missing target", async () => {
    champs.findById.mockResolvedValue(null);

    await expect(championMode.loadTarget(99)).resolves.toBeNull();
  });
});

describe("splash target", () => {
  it("loads the skin's splash art", async () => {
    jest.mocked(skin.findById).mockResolvedValue({
      id: 40,
      championId: 1,
      key: "1",
      name: "Dynasty Ahri",
      champion: ahri,
    });

    const target = await splashMode.loadTarget(40);

    expect(target?.answer.key).toBe("Ahri");
    expect(target?.answer.image).toBe("Ahri_1.webp");
    await expectImage(await target?.asset(), "splash/Ahri_1.webp");
  });

  it("is null for a missing skin", async () => {
    jest.mocked(skin.findById).mockResolvedValue(null);

    await expect(splashMode.loadTarget(40)).resolves.toBeNull();
  });
});

describe("ability target", () => {
  it("loads the ability icon", async () => {
    jest.mocked(ability.findById).mockResolvedValue({
      id: 5,
      championId: 1,
      key: "Q",
      name: "Orb of Deception",
      champion: ahri,
    });

    const target = await abilityMode.loadTarget(5);

    expect(target?.answer.name).toBe("Ahri");
    expect(target?.answer.image).toBe("Ahri_Q.webp");
    await expectImage(await target?.asset(), "abilities/Ahri_Q.webp");
  });
});

describe("item target", () => {
  it("loads the item's own image, so its id never reaches the client", async () => {
    jest.mocked(itemV2.findByItemId).mockResolvedValue({
      id: 1,
      itemId: 3089,
      name: "Rabadon's Deathcap",
    });

    const target = await itemMode.loadTarget(3089);

    expect(target?.answer).toEqual({
      name: "Rabadon's Deathcap",
      key: "3089",
      title: null,
    });
    await expectImage(await target?.asset(), "items/3089.webp");
  });
});

describe("legacy item target", () => {
  it("loads the legacy item image", async () => {
    jest.mocked(oldItemV2.findById).mockResolvedValue({
      id: 12,
      name: "Wriggle's Lantern",
      old_item_key: "wriggle",
    });

    const target = await oldItemMode.loadTarget(12);

    expect(target?.answer).toEqual({
      name: "Wriggle's Lantern",
      key: "wriggle",
      title: null,
    });
    await expectImage(await target?.asset(), "oldItems/wriggle.webp");
  });
});
