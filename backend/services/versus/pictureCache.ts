import { logger } from "../../configs/logger";
import type { PictureStore } from "./pictureStore";
import { createRenderQueue, type RenderJob } from "./renderQueue";

const HOUR_MS = 3_600_000;

/** A rendered picture: every stage, without the id and key each round adds. */
export type Picture = { stages: Buffer[] };
type Stored = { picture: Picture; bytes: number; expiresAt: number };
type Loaded = { picture: Picture; isStored: boolean };
type Pending = {
  loaded: Promise<Loaded>;
  // Everyone waiting for it. The first one's job is the one in the queue.
  jobs: [RenderJob, ...RenderJob[]];
};

/**
 * Rendered round pictures shared by every room, so a picture is rendered once
 * however many rooms draw it. What isn't in memory comes from `store`, if there is
 * one, and otherwise goes through the render queue and is stored.
 *
 * A picture is dropped from memory after `ttlMs`, used or not, so one that was
 * replaced in the store is picked up. Above `maxBytes` the least recently used go
 * first.
 */
export function createPictureCache({
  maxBytes = 256 * 1024 * 1024,
  ttlMs = 6 * HOUR_MS,
  queue = createRenderQueue(),
  store: disk = null,
}: {
  maxBytes?: number;
  ttlMs?: number;
  queue?: ReturnType<typeof createRenderQueue>;
  store?: Pick<PictureStore, "read" | "write"> | null;
} = {}) {
  // A Map iterates in insertion order, so re-inserting on use keeps the least
  // recently used first.
  const stored = new Map<string, Stored>();
  const pending = new Map<string, Pending>();
  let total = 0;

  function drop(key: string): void {
    total -= stored.get(key)?.bytes ?? 0;
    stored.delete(key);
  }

  const bytesOf = ({ stages }: Picture): number =>
    stages.reduce((sum, { length }) => sum + length, 0);

  function keep(key: string, picture: Picture): void {
    drop(key);
    const bytes = bytesOf(picture);
    stored.set(key, { picture, bytes, expiresAt: Date.now() + ttlMs });
    total += bytes;
    let evicted = 0;
    let evictedBytes = 0;
    for (const oldest of stored.keys()) {
      if (total <= maxBytes) break;
      evictedBytes += stored.get(oldest)?.bytes ?? 0;
      evicted += 1;
      drop(oldest);
    }
    if (evicted > 0) {
      logger.info(
        { evicted, evictedBytes, cacheBytes: total, maxBytes },
        "Versus pictures pushed out of memory by newer ones",
      );
    }
  }

  function fromMemory(key: string): Picture | null {
    const found = stored.get(key);
    if (!found) return null;
    if (Date.now() >= found.expiresAt) {
      logger.debug(
        { key, bytes: found.bytes },
        "Versus picture expired from memory",
      );
      drop(key);
      return null;
    }
    stored.delete(key);
    stored.set(key, found);
    return found.picture;
  }

  async function renderAndStore(
    key: string,
    job: RenderJob,
    run: () => Promise<Picture>,
  ): Promise<Loaded> {
    const queuedAt = Date.now();
    const picture = await queue.run(job, run);
    logger.info(
      {
        isUrgent: job.isUrgent,
        totalMs: Date.now() - queuedAt,
        bytes: bytesOf(picture),
        stages: picture.stages.length,
        isStoring: disk !== null,
      },
      "Versus picture rendered",
    );
    // Players are waiting, so they don't wait for the disk as well.
    disk?.write(key, picture).catch((err: unknown) => {
      logger.warn({ err }, "Failed to store a versus picture");
    });
    return { picture, isStored: false };
  }

  async function fromDisk(key: string): Promise<Picture | null> {
    if (!disk) return null;
    const startedAt = Date.now();
    try {
      const picture = await disk.read(key);
      logger.debug(
        { key, isFound: picture !== null, readMs: Date.now() - startedAt },
        "Versus picture looked up on disk",
      );
      return picture;
    } catch (err) {
      logger.warn({ err }, "Failed to read a stored versus picture");
      return null;
    }
  }

  async function load(
    key: string,
    job: RenderJob,
    run: () => Promise<Picture>,
  ): Promise<Loaded> {
    const loaded = disk
      ? fromDisk(key).then((picture) =>
          picture ? { picture, isStored: true } : renderAndStore(key, job, run),
        )
      : renderAndStore(key, job, run);
    pending.set(key, { loaded, jobs: [job] });
    try {
      const result = await loaded;
      keep(key, result.picture);
      return result;
    } finally {
      pending.delete(key);
    }
  }

  return {
    /** `isHit` is false only for the room whose request rendered the picture. */
    async get(
      key: string,
      job: RenderJob,
      run: () => Promise<Picture>,
    ): Promise<{ picture: Picture; isHit: boolean }> {
      const found = fromMemory(key);
      if (found) {
        logger.debug({ key }, "Versus picture found in memory");
        return { picture: found, isHit: true };
      }
      const shared = pending.get(key);
      if (!shared) {
        logger.debug({ key, isUrgent: job.isUrgent }, "Versus picture wanted");
        const { picture, isStored } = await load(key, job, run);
        return { picture, isHit: isStored };
      }
      shared.jobs.push(job);
      logger.debug(
        { key, isUrgent: job.isUrgent, sharedBy: shared.jobs.length },
        "Versus picture is already being made, so this room waits for it",
      );
      if (job.isUrgent) queue.hurry(shared.jobs[0]);
      return { picture: (await shared.loaded).picture, isHit: true };
    },
    /**
     * Renders a picture into the store only, so making one ahead doesn't push out
     * those in use. Rejects when it can't be stored.
     */
    async save(key: string, run: () => Promise<Picture>): Promise<void> {
      const picture = await queue.run({ isUrgent: false }, run);
      logger.debug(
        { key, bytes: bytesOf(picture) },
        "Versus picture made ahead",
      );
      await disk?.write(key, picture);
    },
    isIdle: () => queue.isIdle(),
    /** Its round is due now, whichever room asked for the picture first. */
    hurry(job: RenderJob): void {
      job.isUrgent = true;
      for (const { jobs } of pending.values()) {
        if (jobs.includes(job)) queue.hurry(jobs[0]);
      }
    },
    bytes: () => total,
  };
}

export type PictureCache = ReturnType<typeof createPictureCache>;
