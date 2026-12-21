import { logger } from "../../../configs/logger";
import * as championV2 from "../../../models/v2/champion";
import * as oldItemV2 from "../../../models/v2/oldItem";
import * as skin from "../../../models/v2/skin";
import { readImage } from "../../../services/images";
import { pickRandom } from "../../../services/random";
import { loadContent, loadTarget } from "../../../services/versus/content";
import { championFixture } from "../../helpers/fixtures";

jest.mock("../../../cache/cache");
jest.mock("../../../models/v2/champion");
jest.mock("../../../models/v2/oldItem");
jest.mock("../../../models/v2/skin");
jest.mock("../../../services/images");
jest.mock("../../../services/random");

const champs = jest.mocked(championV2);
const images = jest.mocked(readImage);
const pick = jest.mocked(pickRandom);

const ahri = championFixture();
const garen = championFixture({ id: 2, name: "Garen", championKey: "Garen" });
const unused = { targets: {}, answers: [] };

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(logger, "warn").mockImplementation(() => undefined);
  pick.mockImplementation((list) => list[0]);
  champs.findAllIds.mockResolvedValue([1, 2]);
  champs.findById.mockImplementation(async (id) => (id === 1 ? ahri : garen));
});

describe("picking a round", () => {
  it("loads a target and its asset for a chosen mode", async () => {
    await expect(loadContent(["champion"], unused)).resolves.toMatchObject({
      mode: "champion",
      pickedId: 1,
      targetRef: 1,
      target: { answer: { name: "Ahri" } },
      asset: { kind: "none" },
    });
  });

  it("uses the variant the mode prepared", async () => {
    jest
      .mocked(skin.findByChampionId)
      .mockResolvedValue([
        { id: 40, championId: 1, key: "1", name: "Dynasty Ahri" },
      ]);
    jest.mocked(skin.findById).mockResolvedValue({
      id: 40,
      championId: 1,
      key: "1",
      name: "Dynasty Ahri",
      champion: ahri,
    });
    images.mockResolvedValue(Buffer.from("art"));

    await expect(loadContent(["splash"], unused)).resolves.toMatchObject({
      pickedId: 1,
      targetRef: 40,
      asset: { kind: "image", source: Buffer.from("art") },
    });
  });

  it("skips targets already used", async () => {
    const content = await loadContent(["champion"], {
      targets: { champion: [1] },
      answers: [],
    });

    expect(content.pickedId).toBe(2);
  });

  it("avoids an answer already used in the game", async () => {
    pick
      .mockImplementationOnce((list) => list[0])
      .mockImplementationOnce((list) => list[0])
      .mockImplementationOnce((list) => list[0])
      .mockImplementationOnce((list) => list[1]);

    const content = await loadContent(["champion"], {
      targets: {},
      answers: ["Ahri"],
    });

    expect(content.target.answer.name).toBe("Garen");
  });

  it("repeats an answer rather than failing when nothing else is left", async () => {
    champs.findAllIds.mockResolvedValue([1]);

    const content = await loadContent(["champion"], {
      targets: { champion: [1] },
      answers: ["Ahri"],
    });

    expect(content.target.answer.name).toBe("Ahri");
  });

  it("retries a pick that fails", async () => {
    jest
      .mocked(oldItemV2.findAllIds)
      .mockRejectedValueOnce(new Error("db"))
      .mockResolvedValue([12]);
    jest
      .mocked(oldItemV2.findById)
      .mockResolvedValue({ id: 12, name: "Wriggle", old_item_key: "w" });
    images
      .mockRejectedValueOnce(new Error("ENOENT"))
      .mockResolvedValue(Buffer.from("png"));

    await expect(loadContent(["oldItem"], unused)).resolves.toMatchObject({
      asset: { source: Buffer.from("png") },
    });
    expect(logger.warn).toHaveBeenCalledTimes(2);
  });

  it("fails when there is nothing to pick", async () => {
    champs.findAllIds.mockResolvedValue([]);

    await expect(loadContent(["champion"], unused)).rejects.toThrow(
      "Could not load a versus round",
    );
  });

  it("reloads a stored target", async () => {
    const target = await loadTarget("champion", 2);

    expect(target?.answer.name).toBe("Garen");
  });
});
