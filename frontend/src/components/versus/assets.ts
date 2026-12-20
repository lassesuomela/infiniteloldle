import type { VersusRoundAsset } from "../../types/versus";
import { base64Image } from "../games/components/core/loaders";
import { itemSrc } from "../games/modes";

export function assetSrc(asset: VersusRoundAsset["asset"]): string | null {
  switch (asset.kind) {
    case "none":
      return null;
    case "image":
      return base64Image(asset.base64);
    case "item":
      return itemSrc(asset.itemId);
  }
}

// Resolves on failure too: a broken image must not hold up the other players.
export const loadImage = (src: string | null): Promise<void> =>
  new Promise((resolve) => {
    if (src === null) {
      resolve();
      return;
    }
    const image = new Image();
    image.onload = () => resolve();
    image.onerror = () => resolve();
    image.src = src;
  });
