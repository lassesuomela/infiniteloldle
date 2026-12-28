import { createCipheriv, randomBytes, randomInt, randomUUID } from "crypto";
import sharp, { type CreateRaw } from "sharp";
import type { VersusSettings } from "../../types/versus";
import type { RoundAsset } from "../modes/types";

/**
 * Number of blur stages per picture. Stage 0 is the most blurred and the last one
 * is sharp. The server sends a stage one step before it is due, never further
 * ahead, so the client can blur smoothly down to it without being able to skip to
 * the sharp one.
 */
export const STAGES = 24;
const LAST = STAGES - 1;

/**
 * Blur of stage 0 as a share of the picture's width: the 1em CSS blur the client
 * used on a 620 px picture.
 */
export const MAX_BLUR = 0.026;

/** Gaussian sigma of a stage, as a share of the picture's width. Stage 0 gets `MAX_BLUR`, the sharp stage 0. */
export const stageBlur = (stage: number): number =>
  MAX_BLUR * (1 - stage / LAST);

// Enough pixels per sigma that scaling a small stage up doesn't show.
const PIXELS_PER_SIGMA = 6;

/**
 * How the host wants the pictures altered. It is applied here, so the client only
 * ever receives the finished picture.
 */
export type PictureModifiers = Pick<
  VersusSettings,
  "monochrome" | "flipped" | "blur"
>;

const NO_MODIFIERS: PictureModifiers = {
  monochrome: false,
  flipped: false,
  blur: "smooth",
};

const GREY: [
  [number, number, number],
  [number, number, number],
  [number, number, number],
] = [
  [0.2126, 0.7152, 0.0722],
  [0.2126, 0.7152, 0.0722],
  [0.2126, 0.7152, 0.0722],
];

// A block of this many sigmas across looks about as coarse as that blur.
const BLOCK_PER_SIGMA = 3.5;
// Blocky stages are this wide, give or take the whole number of pixels per
// block, so a small picture still shows crisp blocks when it is scaled up.
const BLOCKY_WIDTH = 480;

/** A round picture ready to send: every stage, plus the sealed first stage and its key. */
export type PreparedAsset = {
  id: string;
  // Opens `sealed` once the round starts.
  key: Buffer;
  // Stage 0, sent during the countdown so the client has it in time.
  sealed: { iv: string; data: string };
  stages: Buffer[];
};

// 1-3 % off each edge, so a picture that is rendered again has other pixels than
// last time.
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

type Pixels = { data: Buffer; raw: CreateRaw };

// The cropped picture with the modifiers applied, as pixels every stage reads.
async function basePicture(
  source: Buffer,
  { monochrome, flipped }: PictureModifiers,
): Promise<Pixels> {
  const { width, height } = await sharp(source).metadata();
  if (!width || !height) throw new Error("Round picture has no size");
  const left = Math.floor(width * cropShare());
  const top = Math.floor(height * cropShare());
  let picture = sharp(source).extract({
    left,
    top,
    width: width - left - Math.floor(width * cropShare()),
    height: height - top - Math.floor(height * cropShare()),
  });
  // Not greyscale(), which drops the alpha channel of a transparent icon.
  if (monochrome) picture = picture.recomb(GREY);
  if (flipped) picture = picture.rotate(180);
  const { data, info } = await picture
    .raw()
    .toBuffer({ resolveWithObject: true });
  return {
    data,
    raw: { width: info.width, height: info.height, channels: info.channels },
  };
}

const smoothStage = ({ data, raw }: Pixels, blur: number): Promise<Buffer> => {
  const picture = sharp(data, { raw });
  if (blur === 0) return picture.webp({ quality: quality() }).toBuffer();
  // A blurred stage carries little detail, so it is sent only as wide as
  // its blur needs, and the browser scales it up.
  const width = Math.min(
    raw.width,
    Math.max(8, Math.ceil(PIXELS_PER_SIGMA / blur)),
  );
  return picture
    .resize({ width })
    .blur(Math.max(blur * width, 0.3))
    .webp({ quality: quality() })
    .toBuffer();
};

async function blockyStage(
  { data, raw }: Pixels,
  blur: number,
): Promise<Buffer> {
  if (blur === 0) {
    return sharp(data, { raw }).webp({ quality: quality() }).toBuffer();
  }
  const across = Math.min(
    Math.ceil(1 / (BLOCK_PER_SIGMA * blur)),
    raw.width,
    BLOCKY_WIDTH,
  );
  const down = Math.max(1, Math.round((across * raw.height) / raw.width));
  const scale = Math.floor(BLOCKY_WIDTH / across);
  const cells = await sharp(data, { raw })
    .resize(across, down, { fit: "fill" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  // Lossless, so the edges between blocks stay exact.
  return sharp(cells.data, {
    raw: {
      width: cells.info.width,
      height: cells.info.height,
      channels: cells.info.channels,
    },
  })
    .resize(across * scale, down * scale, { kernel: "nearest", fit: "fill" })
    .webp({ lossless: true })
    .toBuffer();
}

async function makeStages(
  source: Buffer,
  modifiers: PictureModifiers,
): Promise<Buffer[]> {
  const base = await basePicture(source, modifiers);
  const stage = modifiers.blur === "blocky" ? blockyStage : smoothStage;
  const stages = await Promise.all(
    Array.from({ length: STAGES }, (_, index) => stage(base, stageBlur(index))),
  );
  return packed(stages);
}

// Pictures are kept for hours. sharp's own buffers lie scattered among the large
// ones it renders with, and keeping them stops that memory from being given back.
function packed(images: Buffer[]): Buffer[] {
  const block = Buffer.allocUnsafeSlow(
    images.reduce((sum, { length }) => sum + length, 0),
  );
  let end = 0;
  return images.map((image) => {
    const start = end;
    end += image.copy(block, start);
    return block.subarray(start, end);
  });
}

/**
 * Makes a fresh key and seals stage 0 with it. The key is only released when the
 * round starts (see `reveal.ts`), so stage 0 is useless before then.
 *
 * @throws {Error} when `stages` is empty.
 */
export function sealStages(stages: Buffer[]): PreparedAsset {
  const first = stages[0];
  if (!first) throw new Error("Round picture has no stages");
  const key = randomBytes(32);
  return { id: randomUUID(), key, sealed: seal(first, key), stages };
}

/**
 * Crops and modifies a round picture and makes all its stages. The stages are
 * rendered concurrently. Resolves `null` for a round that has no picture.
 */
export async function prepareAsset(
  asset: RoundAsset,
  modifiers: PictureModifiers = NO_MODIFIERS,
): Promise<PreparedAsset | null> {
  if (asset.kind === "none") return null;
  return sealStages(await makeStages(await asset.read(), modifiers));
}

/** A round's own id and key for a picture that rooms share. */
export const reissue = ({
  stages,
}: Pick<PreparedAsset, "stages">): PreparedAsset => sealStages(stages);

/** Names a rendered picture: the same key always looks the same. */
export const pictureKey = (
  name: string,
  { monochrome, flipped, blur }: PictureModifiers,
): string => [name, blur, monochrome, flipped].join("|");

/** The type of `prepareAsset`, so the engine can take a stub in tests. */
export type PrepareAsset = typeof prepareAsset;
