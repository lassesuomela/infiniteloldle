import { promises as fsp } from "fs";
import os from "os";
import path from "path";
import sharp, { type Sharp } from "sharp";
import { defined } from "../../helpers/defined";
import * as clientData from "../../../cron/scripts/utils/clientData";
import * as http from "../../../cron/scripts/utils/http";
import {
  createImageStore,
  type ImageStore,
} from "../../../cron/scripts/utils/images";

jest.mock("../../../cron/scripts/utils/http");
jest.mock("../../../cron/scripts/utils/clientData");

const getBuffer = jest.mocked(http.getBuffer);
const fetchClientChampion = jest.mocked(clientData.fetchClientChampion);

const picture = () =>
  sharp({
    create: { width: 120, height: 120, channels: 3, background: "#336699" },
  })
    .png()
    .toBuffer();

describe("image store", () => {
  let root: string;
  let images: ImageStore;
  const exists = (file: string) =>
    fsp.access(path.join(root, file)).then(
      () => true,
      () => false,
    );

  beforeEach(async () => {
    jest.resetAllMocks();
    root = await fsp.mkdtemp(path.join(os.tmpdir(), "cron-images-"));
    images = createImageStore(root);
  });
  afterEach(() => fsp.rm(root, { recursive: true, force: true }));

  it("writes the icon as webp for backend and frontend, also at 40x40", async () => {
    getBuffer.mockResolvedValue(await picture());

    await images.saveIcon({ id: "Ahri", iconUrl: "https://x/Ahri.png" });

    for (const file of [
      "backend/images/champions/icons/Ahri.webp",
      "frontend/public/champions/Ahri.webp",
      "backend/images/40_40/champions/Ahri.webp",
      "frontend/public/40_40/champions/Ahri.webp",
    ]) {
      const { format, width } = await sharp(path.join(root, file)).metadata();
      expect({ file, format, width }).toEqual({
        file,
        format: "webp",
        width: file.includes("40_40") ? 40 : 120,
      });
    }
  });

  it("writes ability icons for backend and frontend", async () => {
    getBuffer.mockResolvedValue(await picture());

    await images.saveAbilityIcon("Ahri", { key: "Q", iconUrl: "https://x/q" });

    expect(await exists("backend/images/champions/abilities/Ahri_Q.webp")).toBe(
      true,
    );
    expect(await exists("frontend/public/abilities/Ahri_Q.webp")).toBe(true);
  });

  it("writes item icons where versus and the frontend read them", async () => {
    getBuffer.mockResolvedValue(await picture());

    await images.saveItemIcon({ itemId: 3084, iconUrl: "https://x/3084.png" });

    expect(await exists("backend/items/3084.webp")).toBe(true);
    expect(await exists("frontend/public/items/3084.webp")).toBe(true);
  });

  it("writes nothing when the download is not a picture", async () => {
    getBuffer.mockResolvedValue(Buffer.from("<html>nope</html>"));

    await expect(
      images.saveIcon({ id: "Ahri", iconUrl: "https://x/Ahri.png" }),
    ).rejects.toThrow();
    expect(await fsp.readdir(root)).toEqual([]);
  });

  it("falls back to the game client's splash", async () => {
    getBuffer
      .mockRejectedValueOnce(new Error("status 403"))
      .mockResolvedValueOnce(await picture());
    fetchClientChampion.mockResolvedValue({
      damageType: "Magic",
      splashUrls: new Map([[46, "https://client/46.jpg"]]),
    });

    await images.saveSplash({ id: "Fiddlesticks", key: 9 }, 46);

    expect(getBuffer).toHaveBeenLastCalledWith("https://client/46.jpg");
    expect(
      await exists("backend/images/champions/splash/Fiddlesticks_46.webp"),
    ).toBe(true);
    expect(
      await exists("frontend/public/splash_arts/Fiddlesticks_46.webp"),
    ).toBe(true);
  });

  it("fails when neither source has the splash", async () => {
    getBuffer.mockRejectedValue(new Error("status 403"));
    fetchClientChampion.mockResolvedValue({
      damageType: "Magic",
      splashUrls: new Map(),
    });

    await expect(
      images.saveSplash({ id: "Ahri", key: 103 }, 99),
    ).rejects.toThrow("status 403");
  });

  it("lists what is missing on disk", async () => {
    getBuffer.mockResolvedValue(await picture());
    await images.saveAbilityIcon("Ahri", { key: "Q", iconUrl: "https://x/q" });

    await expect(
      images.missing("abilities", ["Ahri_Q", "Ahri_W"]),
    ).resolves.toEqual([
      "backend/images/champions/abilities/Ahri_W.webp",
      "frontend/public/abilities/Ahri_W.webp",
    ]);
  });

  describe("hasChanged", () => {
    const art = (background: string) =>
      sharp({ create: { width: 120, height: 120, channels: 3, background } });
    const icon = { key: "Q", iconUrl: "https://x/q" };
    const fetched = async (drawing: Sharp) => {
      getBuffer.mockResolvedValue(await drawing.png().toBuffer());
      const [ability] = await images.fetchAbilityIcon("Ahri", icon);
      return defined(ability);
    };

    it("is false for the same art in slightly other colours", async () => {
      await images.write([await fetched(art("#336699"))]);

      expect(await images.hasChanged(await fetched(art("#366a9c")))).toBe(
        false,
      );
    });

    it("is true for other art, also in only one of the copies", async () => {
      const before = await fetched(art("#336699"));
      const after = await fetched(art("#cc3311"));
      await images.write([before]);
      expect(await images.hasChanged(after)).toBe(true);

      await fsp.writeFile(
        path.join(root, "backend/images/champions/abilities/Ahri_Q.webp"),
        after.webp,
      );
      expect(await images.hasChanged(after)).toBe(true);
    });

    it("is false when there is no picture to compare with", async () => {
      expect(await images.hasChanged(await fetched(art("#336699")))).toBe(
        false,
      );
    });
  });
});
