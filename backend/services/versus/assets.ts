import { createCipheriv, randomBytes, randomInt, randomUUID } from "crypto";
import sharp from "sharp";
import type { RoundAsset } from "../modes/types";

// Stage 0 is the most blurred and the last one is sharp. The server sends a
// stage one step before it is due, never further ahead, so the client can
// blur smoothly down to it without being able to skip to the sharp one.
export const STAGES = 24;
const LAST = STAGES - 1;

// Blur of stage 0 as a share of the picture's width: the 1em CSS blur the
// client used on a 620 px picture.
export const MAX_BLUR = 0.026;

// A Gaussian sigma, as a share of the picture's width.
export const stageBlur = (stage: number): number =>
  MAX_BLUR * (1 - stage / LAST);

// Enough pixels per sigma that scaling a small stage up doesn't show.
const PIXELS_PER_SIGMA = 6;

export type PreparedAsset = {
  id: string;
  // Opens `sealed` once the round starts.
  key: Buffer;
  // Stage 0, sent during the countdown so the client has it in time.
  sealed: { iv: string; data: string };
  stages: Buffer[];
};

// 1-3 % off each edge, so the picture's bytes differ from round to round and
// can't be looked up from an earlier round.
const cropShare = (): number => randomInt(10, 31) / 1000;

const quality = (): number => randomInt(80, 91);

function seal(image: Buffer, key: Buffer): PreparedAsset["sealed"] {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([
    cipher.update(image),
    cipher.final(),
    // Appended, which is how WebCrypto expects it.
    cipher.getAuthTag(),
  ]);
  return { iv: iv.toString("base64"), data: data.toString("base64") };
}

async function makeStages(source: Buffer): Promise<Buffer[]> {
  const { width, height } = await sharp(source).metadata();
  if (!width || !height) throw new Error("Round picture has no size");
  const left = Math.floor(width * cropShare());
  const top = Math.floor(height * cropShare());
  const crop = {
    left,
    top,
    width: width - left - Math.floor(width * cropShare()),
    height: height - top - Math.floor(height * cropShare()),
  };
  return Promise.all(
    Array.from({ length: STAGES }, (_, stage) => {
      const picture = sharp(source).extract(crop);
      const blur = stageBlur(stage);
      if (blur === 0) return picture.webp({ quality: quality() }).toBuffer();
      // A blurred stage carries little detail, so it is sent only as wide as
      // its blur needs, and the browser scales it up.
      const stageWidth = Math.min(
        crop.width,
        Math.max(8, Math.ceil(PIXELS_PER_SIGMA / blur)),
      );
      return picture
        .resize({ width: stageWidth })
        .blur(Math.max(blur * stageWidth, 0.3))
        .webp({ quality: quality() })
        .toBuffer();
    }),
  );
}

export function sealStages(stages: Buffer[]): PreparedAsset {
  const first = stages[0];
  if (!first) throw new Error("Round picture has no stages");
  const key = randomBytes(32);
  return { id: randomUUID(), key, sealed: seal(first, key), stages };
}

export async function prepareAsset(
  asset: RoundAsset,
): Promise<PreparedAsset | null> {
  if (asset.kind === "none") return null;
  return sealStages(await makeStages(asset.source));
}

export type PrepareAsset = typeof prepareAsset;
