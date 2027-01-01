import { promises as fsp } from "fs";
import path from "path";
import sharp from "sharp";

// `npm run build` copies images/, items/ and old_items/ into dist/, so these stay relative.
const directories = {
  splash: "../images/champions/splash",
  abilities: "../images/champions/abilities",
  oldItems: "../old_items",
  // Copies of frontend/public/items, so the picture can be sent without
  // the item id that names it.
  items: "../items",
};

export type ImageKind = keyof typeof directories;

const imagePath = (kind: ImageKind, fileName: string): string =>
  path.join(__dirname, directories[kind], fileName);

export const readBase64 = async (
  kind: ImageKind,
  fileName: string,
): Promise<string> =>
  (await fsp.readFile(imagePath(kind, fileName))).toString("base64");

export const readImage = (kind: ImageKind, fileName: string): Promise<Buffer> =>
  fsp.readFile(imagePath(kind, fileName));

/** The file names of every image of one kind. */
export const listImages = async (kind: ImageKind): Promise<string[]> =>
  (await fsp.readdir(imagePath(kind, ""))).filter((name) =>
    name.endsWith(".webp"),
  );

export const cropCentreBase64 = async (
  kind: ImageKind,
  fileName: string,
): Promise<string> => {
  const image = sharp(imagePath(kind, fileName));
  const { width, height } = await image.metadata();
  if (width === undefined || height === undefined) {
    throw new Error(`No dimensions for ${fileName}`);
  }
  const cropWidth = Math.floor(width * 0.5);
  const cropHeight = Math.floor(height * 0.5);
  const cropped = await image
    .extract({
      left: Math.floor((width - cropWidth) / 2),
      top: Math.floor((height - cropHeight) / 2),
      width: cropWidth,
      height: cropHeight,
    })
    .toBuffer();
  return cropped.toString("base64");
};

export const reencodeBase64 = async (
  kind: ImageKind,
  fileName: string,
): Promise<string> =>
  (await sharp(imagePath(kind, fileName)).toBuffer()).toString("base64");
