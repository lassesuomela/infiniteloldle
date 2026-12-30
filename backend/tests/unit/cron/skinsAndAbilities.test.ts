import { saveNewAbilities } from "../../../cron/scripts/utils/abilities";
import * as ddragon from "../../../cron/scripts/utils/ddragon";
import { images } from "../../../cron/scripts/utils/images";
import { saveNewSkins } from "../../../cron/scripts/utils/skins";
import * as abilityRepo from "../../../models/v2/ability";
import * as championRepo from "../../../models/v2/champion";
import * as skinRepo from "../../../models/v2/skin";
import { championFixture } from "../../helpers/fixtures";
import { championData } from "./fixtures";

jest.mock("../../../cron/scripts/utils/ddragon");
jest.mock("../../../cron/scripts/utils/images", () => ({
  images: { saveSplash: jest.fn(), saveAbilityIcon: jest.fn() },
}));
jest.mock("../../../models/v2/ability");
jest.mock("../../../models/v2/champion");
jest.mock("../../../models/v2/skin");

const store = jest.mocked(images);
const skins = jest.mocked(skinRepo);
const abilities = jest.mocked(abilityRepo);

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(ddragon.fetchLatestPatch).mockResolvedValue("16.24.1");
  jest.mocked(ddragon.fetchChampions).mockResolvedValue([championData()]);
  jest
    .mocked(championRepo.findAll)
    .mockResolvedValue([championFixture({ id: 7, championKey: "Locke" })]);
});

describe("saveNewSkins", () => {
  it("adds only skin numbers the champion does not have", async () => {
    skins.findAllKeys.mockResolvedValue([{ championId: 7, key: "0" }]);

    await expect(saveNewSkins()).resolves.toBe(0);

    expect(store.saveSplash).toHaveBeenCalledTimes(1);
    expect(skins.createForChampion).toHaveBeenCalledWith(7, [
      { key: "1", name: "High Noon Locke" },
    ]);
    expect(skins.syncSkinCounts).toHaveBeenCalledTimes(1);
  });

  it("does not add a skin again after Riot renamed it", async () => {
    skins.findAllKeys.mockResolvedValue([
      { championId: 7, key: "0" },
      { championId: 7, key: "1" },
    ]);

    await expect(saveNewSkins()).resolves.toBe(0);

    expect(skins.createForChampion).not.toHaveBeenCalled();
  });

  it("saves no row for a skin without a splash and reports it", async () => {
    skins.findAllKeys.mockResolvedValue([]);
    store.saveSplash.mockImplementation((_champion, num) =>
      num === 1 ? Promise.reject(new Error("403")) : Promise.resolve(),
    );

    await expect(saveNewSkins()).resolves.toBe(1);

    expect(skins.createForChampion).toHaveBeenCalledWith(7, [
      { key: "0", name: "default" },
    ]);
  });

  it("skips a champion that is not in the database", async () => {
    skins.findAllKeys.mockResolvedValue([]);
    jest.mocked(championRepo.findAll).mockResolvedValue([]);

    await expect(saveNewSkins()).resolves.toBe(0);

    expect(store.saveSplash).not.toHaveBeenCalled();
  });
});

describe("saveNewAbilities", () => {
  it("adds only the missing keys", async () => {
    abilities.findAllKeys.mockResolvedValue(
      (["P", "Q", "W", "E"] as const).map((key) => ({ championId: 7, key })),
    );

    await expect(saveNewAbilities()).resolves.toBe(0);

    expect(abilities.createForChampion).toHaveBeenCalledWith(7, [
      { key: "R", name: "Ability R" },
    ]);
  });

  it("saves no row for an ability without an icon and reports it", async () => {
    abilities.findAllKeys.mockResolvedValue(
      (["P", "Q", "W", "E"] as const).map((key) => ({ championId: 7, key })),
    );
    store.saveAbilityIcon.mockRejectedValue(new Error("403"));

    await expect(saveNewAbilities()).resolves.toBe(1);

    expect(abilities.createForChampion).not.toHaveBeenCalled();
  });
});
