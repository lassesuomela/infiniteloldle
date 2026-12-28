import { setTimeout as delay } from "timers/promises";
import { logger } from "../../configs/logger";
import type { RoundAsset } from "../modes/types";
import type { PictureModifiers } from "./assets";
import type { PictureStore } from "./pictureStore";

export type FillerPicture = {
  key: string;
  asset: RoundAsset;
  modifiers: PictureModifiers;
};

type Options = {
  store: Pick<PictureStore, "fileOf" | "list" | "remove">;
  /** Every picture to keep ready, the most wanted first. */
  list: () => Promise<FillerPicture[]>;
  /** Resolves `false` for a picture that can't be made, and rejects when it can't be stored. */
  save: (picture: FillerPicture) => Promise<boolean>;
  /** True when no game is waiting for a picture. */
  isIdle: () => boolean;
};

const CYCLE_DAYS = 7;
const DAY_MS = 86_400_000;
const BUSY_WAIT_MS = 1000;
const PROGRESS_EVERY = 250;

/**
 * Makes round pictures ahead of time while no game needs the renderer. `refresh`
 * is meant to run once a night: it replaces the oldest seventh, so no picture
 * looks the same for much longer than a week.
 */
export function createPictureFiller({ store, list, save, isIdle }: Options) {
  let isStopped = false;
  let last: Promise<void> = Promise.resolve();

  async function make(
    pass: "fill" | "refresh",
    pictures: FillerPicture[],
  ): Promise<void> {
    let made = 0;
    let failed = 0;
    let waitedMs = 0;
    const passStarted = Date.now();
    logger.info(
      { pass, total: pictures.length },
      "Making versus pictures ahead",
    );
    try {
      // One at a time on purpose: players come first.
      /* oxlint-disable no-await-in-loop */
      for (const picture of pictures) {
        if (!isIdle() && !isStopped) {
          const waitStarted = Date.now();
          logger.debug({ pass }, "Versus pictures wait for the renderer");
          while (!isIdle() && !isStopped) await delay(BUSY_WAIT_MS);
          waitedMs += Date.now() - waitStarted;
        }
        if (isStopped) break;
        const started = Date.now();
        if (await save(picture)) made += 1;
        else failed += 1;
        const done = made + failed;
        if (done % PROGRESS_EVERY === 0 && done < pictures.length) {
          logger.info(
            { pass, done, total: pictures.length, made, failed },
            "Making versus pictures ahead, progress",
          );
        }
        // As much rest as work, which leaves the rest of the site room.
        await delay(Date.now() - started);
      }
      /* oxlint-enable no-await-in-loop */
    } finally {
      logger.info(
        {
          pass,
          made,
          failed,
          skipped: pictures.length - made - failed,
          isStopped,
          waitedMs,
          durationMs: Date.now() - passStarted,
        },
        "Versus pictures made ahead",
      );
    }
  }

  const run = (pass: () => Promise<void>): Promise<void> => {
    last = last.then(pass).catch((err: unknown) => {
      logger.error({ err }, "Could not make versus pictures ahead");
    });
    return last;
  };

  return {
    /** Makes the pictures that aren't stored yet. */
    fill: () =>
      run(async () => {
        const stored = new Set((await store.list()).map(({ file }) => file));
        const pictures = await list();
        logger.info(
          { wanted: pictures.length, stored: stored.size },
          "Checking which versus pictures are stored",
        );
        await make(
          "fill",
          pictures.filter(({ key }) => !stored.has(store.fileOf(key))),
        );
      }),

    /**
     * Makes what is missing and replaces the oldest seventh. Files that belong to
     * no picture any more are removed once they are a week old.
     */
    refresh: () =>
      run(async () => {
        const pictures = await list();
        const kept = new Set(pictures.map(({ key }) => store.fileOf(key)));
        const files = await store.list();
        const isOld = ({ savedAt }: { savedAt: number }) =>
          savedAt <= Date.now() - CYCLE_DAYS * DAY_MS;
        const unused = files.filter(
          (entry) => !kept.has(entry.file) && isOld(entry),
        );
        await Promise.all(unused.map(({ file }) => store.remove(file)));
        logger.info(
          {
            wanted: pictures.length,
            stored: files.length,
            removed: unused.length,
          },
          "Refreshing stored versus pictures",
        );
        const savedAt = new Map(
          files.map((entry) => [entry.file, entry.savedAt]),
        );
        const age = ({ key }: FillerPicture) =>
          savedAt.get(store.fileOf(key)) ?? 0;
        const isMissing = (picture: FillerPicture) => age(picture) === 0;
        const oldest = pictures
          .filter((picture) => !isMissing(picture))
          .sort((a, b) => age(a) - age(b))
          .slice(0, Math.ceil(pictures.length / CYCLE_DAYS));
        await make("refresh", [...pictures.filter(isMissing), ...oldest]);
      }),

    /** Ends the pass that is running, after the picture it is making. */
    stop(): void {
      logger.debug("Versus picture filler stopping");
      isStopped = true;
    },
  };
}
