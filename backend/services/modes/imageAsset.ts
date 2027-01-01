import { readImage, type ImageKind } from "../images";
import type { RoundAsset } from "./types";

export const imageAsset = (
  kind: ImageKind,
  fileName: string,
): Extract<RoundAsset, { kind: "image" }> => ({
  kind: "image",
  name: `${kind}/${fileName}`,
  read: () => readImage(kind, fileName),
});
