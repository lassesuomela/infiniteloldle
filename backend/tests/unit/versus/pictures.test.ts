import { mkdtemp, readdir, rm } from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import schedule, { type Job } from "node-schedule";
import { logger } from "../../../configs/logger";
import { listImages, readImage } from "../../../services/images";
import { pictureKey } from "../../../services/versus/assets";
import {
  createPictures,
  picturesToMake,
} from "../../../services/versus/pictures";
import { TEST_WEBP } from "../../helpers/versus";

jest.mock("../../../services/images");

const plain = { monochrome: false, flipped: false, blur: "smooth" } as const;
const FILES: Record<string, string[]> = {
  splash: ["Ahri_0.webp"],
  abilities: ["Ahri_Q.webp"],
  items: ["1001.webp"],
  oldItems: ["Zeal.webp"],
};

let dir: string;
const cancel = jest.fn();

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "pictures-"));
  jest.mocked(listImages).mockImplementation(async (kind) => FILES[kind] ?? []);
  jest
    .mocked(schedule.scheduleJob)
    .mockReturnValue({ cancel } as Partial<Job> as Job);
  jest.mocked(readImage).mockResolvedValue(TEST_WEBP);
});

afterEach(() => rm(dir, { recursive: true, force: true }));

describe("pictures made ahead", () => {
  it("are every image with every mix of modifiers, unmodified splash art first", async () => {
    const keys = (await picturesToMake()).map(({ key }) => key);

    expect(keys).toHaveLength(32);
    expect(new Set(keys).size).toBe(32);
    // The name the splash mode gives its picture.
    expect(keys[0]).toBe(pictureKey("splash/Ahri_0.webp", plain));
  });

  it("go on without a folder of images that is missing", async () => {
    const warn = jest.spyOn(logger, "warn").mockImplementation(() => undefined);
    jest.mocked(listImages).mockImplementation(async (kind) => {
      if (kind === "items") throw new Error("ENOENT");
      return FILES[kind] ?? [];
    });

    await expect(picturesToMake()).resolves.toHaveLength(24);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("are used by the game after a restart, without rendering", async () => {
    // One kind only: rendering all of them takes too long for a loaded machine.
    jest
      .mocked(listImages)
      .mockImplementation(async (kind) =>
        kind === "splash" ? (FILES[kind] ?? []) : [],
      );
    const first = createPictures({ dir });
    const isFull = async () => (await readdir(dir)).length === 8;
    while (!(await isFull())) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    first.stop();

    const second = createPictures({ dir });
    const render = jest.fn();
    const { picture, isHit } = await second.cache.get(
      pictureKey("splash/Ahri_0.webp", plain),
      { isUrgent: true },
      render,
    );
    second.stop();

    expect(isHit).toBe(true);
    expect(picture.stages).toHaveLength(24);
    expect(render).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledTimes(2);
  });
});
