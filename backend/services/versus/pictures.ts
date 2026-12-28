import schedule from "node-schedule";
import { logger } from "../../configs/logger";
import { listImages, type ImageKind } from "../images";
import { imageAsset } from "../modes/imageAsset";
import { pictureKey, prepareAsset, type PictureModifiers } from "./assets";
import { createPictureCache } from "./pictureCache";
import { createPictureFiller, type FillerPicture } from "./pictureFiller";
import { createPictureStore } from "./pictureStore";

// The most played first, so those are ready first.
const KINDS: ImageKind[] = ["splash", "abilities", "items", "oldItems"];

// Every mix, the likely ones first.
const MADE_AHEAD: PictureModifiers[] = [
  { monochrome: false, flipped: false },
  { monochrome: true, flipped: false },
  { monochrome: false, flipped: true },
  { monochrome: true, flipped: true },
].flatMap((modifiers) => [
  { ...modifiers, blur: "smooth" as const },
  { ...modifiers, blur: "blocky" as const },
]);

async function filesOf(kind: ImageKind): Promise<string[]> {
  try {
    return await listImages(kind);
  } catch (err) {
    logger.warn({ err, kind }, "No images to make versus pictures from");
    return [];
  }
}

/** Every picture worth having ready before a game asks for it. */
export async function picturesToMake(): Promise<FillerPicture[]> {
  const files = await Promise.all(
    KINDS.map(async (kind) =>
      (await filesOf(kind)).map((file) => imageAsset(kind, file)),
    ),
  );
  const assets = files.flat();
  logger.debug(
    {
      images: Object.fromEntries(
        KINDS.map((kind, i) => [kind, files[i]?.length ?? 0]),
      ),
    },
    "Versus pictures to make ahead",
  );
  return MADE_AHEAD.flatMap((modifiers) =>
    assets.map((asset) => ({
      key: pictureKey(asset.name, modifiers),
      asset,
      modifiers,
    })),
  );
}

/**
 * The round pictures of the versus server. With a `dir` they are also kept on disk,
 * made ahead from startup on, and partly replaced every night at `refreshHour`.
 */
export function createPictures({
  dir,
  refreshHour = 3,
}: { dir?: string | undefined; refreshHour?: number | undefined } = {}) {
  if (!dir) {
    logger.info("Versus pictures are kept in memory only, none are made ahead");
    return { cache: createPictureCache(), stop: () => undefined };
  }

  const store = createPictureStore(dir);
  const cache = createPictureCache({ store });

  async function save({ key, asset, modifiers }: FillerPicture) {
    let isMade = false;
    try {
      await cache.save(key, async () => {
        const made = await prepareAsset(asset, modifiers);
        if (!made) throw new Error("No round picture was made");
        isMade = true;
        return made;
      });
      return true;
    } catch (err) {
      if (isMade) throw err;
      logger.debug({ err, key }, "Could not make a versus picture ahead");
      return false;
    }
  }

  const filler = createPictureFiller({
    store,
    list: picturesToMake,
    save,
    isIdle: () => cache.isIdle(),
  });
  void filler.fill();
  const job = schedule.scheduleJob({ hour: refreshHour, minute: 0 }, () => {
    logger.info("Nightly versus picture refresh started");
    void filler.refresh();
  });
  logger.info({ dir, refreshHour }, "Versus pictures are kept on disk");

  return {
    cache,
    stop: () => {
      logger.info("Versus pictures stopping");
      job.cancel();
      filler.stop();
    },
  };
}
