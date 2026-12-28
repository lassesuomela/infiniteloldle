import { createHash, randomUUID } from "crypto";
import fsp from "fs/promises";
import path from "path";
import { logger } from "../../configs/logger";
import type { Picture } from "./pictureCache";

// Part of every file name. Bump when rendering changes, so old files are ignored
// and the nightly refresh removes them.
const FORMAT = 1;

const NUMBER_BYTES = 4;

export type StoredFile = { file: string; savedAt: number };

const isMissing = (err: unknown): boolean =>
  typeof err === "object" &&
  err !== null &&
  "code" in err &&
  err.code === "ENOENT";

// The number of stages, the size of each, then the stages.
function pack({ stages }: Picture): Buffer {
  const header = Buffer.alloc((stages.length + 1) * NUMBER_BYTES);
  [stages.length, ...stages.map(({ length }) => length)].forEach((n, index) => {
    header.writeUInt32LE(n, index * NUMBER_BYTES);
  });
  return Buffer.concat([header, ...stages]);
}

function unpack(data: Buffer): Picture | null {
  if (data.length < NUMBER_BYTES) return null;
  const count = data.readUInt32LE(0);
  let end = (count + 1) * NUMBER_BYTES;
  if (count === 0 || end > data.length) return null;
  const stages = Array.from({ length: count }, (_, index) => {
    const start = end;
    end += data.readUInt32LE((index + 1) * NUMBER_BYTES);
    return data.subarray(start, end);
  });
  return end === data.length ? { stages } : null;
}

/**
 * Rendered round pictures on disk, one file each, so they outlive a restart.
 * `write` refuses to leave less than `minFreeBytes` on the disk, which the
 * database shares.
 */
export function createPictureStore(
  dir: string,
  { minFreeBytes = 2 * 1024 ** 3 } = {},
) {
  // Hashed because a key has characters a file name can't.
  const fileOf = (key: string): string =>
    `${FORMAT}-${createHash("sha256").update(key).digest("hex")}`;

  async function savedAt(file: string): Promise<StoredFile | null> {
    try {
      return { file, savedAt: (await fsp.stat(path.join(dir, file))).mtimeMs };
    } catch (err) {
      if (isMissing(err)) return null;
      throw err;
    }
  }

  return {
    fileOf,

    /** Resolves `null` for a picture that isn't there or whose file is damaged. */
    async read(key: string): Promise<Picture | null> {
      const file = fileOf(key);
      try {
        const data = await fsp.readFile(path.join(dir, file));
        const picture = unpack(data);
        if (picture) {
          logger.debug(
            { file, bytes: data.length },
            "Versus picture read from disk",
          );
        } else {
          logger.warn(
            { file, bytes: data.length },
            "Stored versus picture is damaged, so it will be made again",
          );
        }
        return picture;
      } catch (err) {
        if (isMissing(err)) {
          logger.debug({ file }, "Versus picture not on disk");
          return null;
        }
        throw err;
      }
    },

    /** @throws {Error} when the disk is too full. */
    async write(key: string, picture: Picture): Promise<void> {
      await fsp.mkdir(dir, { recursive: true });
      const { bavail, bsize } = await fsp.statfs(dir);
      if (bavail * bsize < minFreeBytes) {
        logger.warn(
          { freeBytes: bavail * bsize, minFreeBytes },
          "Disk is too full to store versus pictures",
        );
        throw new Error("Not enough disk space left for pictures");
      }
      const name = fileOf(key);
      const file = path.join(dir, name);
      // Renamed into place, so nobody reads half a file.
      const unfinished = `${file}.${randomUUID()}`;
      try {
        const data = pack(picture);
        await fsp.writeFile(unfinished, data);
        await fsp.rename(unfinished, file);
        logger.debug(
          { file: name, bytes: data.length, freeBytes: bavail * bsize },
          "Versus picture written to disk",
        );
      } catch (err) {
        await fsp.rm(unfinished, { force: true });
        throw err;
      }
    },

    async list(): Promise<StoredFile[]> {
      try {
        const files = await Promise.all((await fsp.readdir(dir)).map(savedAt));
        return files.filter((entry) => entry !== null);
      } catch (err) {
        if (isMissing(err)) return [];
        throw err;
      }
    },

    async remove(file: string): Promise<void> {
      await fsp.rm(path.join(dir, file), { force: true });
      logger.debug({ file }, "Stored versus picture removed");
    },
  };
}

export type PictureStore = ReturnType<typeof createPictureStore>;
