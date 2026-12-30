import { promises as fsp } from "fs";
import path from "path";
import sharp, { type WebpOptions } from "sharp";
import { logger } from "../../../configs/logger";
import { fetchClientChampion } from "./clientData";
import { splashUrl, type ChampionData, type ItemData } from "./ddragon";
import { getBuffer } from "./http";

const FOLDERS = {
  icons: ["backend/images/champions/icons", "frontend/public/champions"],
  smallIcons: [
    "backend/images/40_40/champions",
    "frontend/public/40_40/champions",
  ],
  splash: ["backend/images/champions/splash", "frontend/public/splash_arts"],
  abilities: [
    "backend/images/champions/abilities",
    "frontend/public/abilities",
  ],
  items: ["backend/items", "frontend/public/items"],
};

export type ImageFolder = keyof typeof FOLDERS;

const SPLASH: WebpOptions = { quality: 90 };
const ICON: WebpOptions = { lossless: true };

/** Downloads pictures and keeps them as webp under `root`, the repository. */
export function createImageStore(root: string) {
  const files = (folder: ImageFolder, name: string) =>
    FOLDERS[folder].map((directory) => `${directory}/${name}.webp`);

  // Renamed into place, so an interrupted run leaves no half-written picture.
  const write = async (folder: ImageFolder, name: string, webp: Buffer) => {
    for (const file of files(folder, name)) {
      const target = path.join(root, file);
      await fsp.mkdir(path.dirname(target), { recursive: true });
      await fsp.writeFile(`${target}.tmp`, webp);
      await fsp.rename(`${target}.tmp`, target);
    }
  };

  const downloadIcon = async (url: string) =>
    sharp(await getBuffer(url))
      .webp(ICON)
      .toBuffer();

  const downloadSplash = async (url: string) =>
    sharp(await getBuffer(url))
      .webp(SPLASH)
      .toBuffer();

  const clientSplash = async (
    champion: Pick<ChampionData, "id" | "key">,
    skinNum: number,
    ddragonError: unknown,
  ) => {
    const { splashUrls } = await fetchClientChampion(champion.key);
    const url = splashUrls.get(skinNum);
    if (url === undefined) throw ddragonError;
    logger.warn(
      { champion: champion.id, skinNum },
      "No splash on DDragon, using the game client's",
    );
    return downloadSplash(url);
  };

  return {
    async saveIcon({ id, iconUrl }: Pick<ChampionData, "id" | "iconUrl">) {
      const icon = sharp(await getBuffer(iconUrl));
      const small = icon.clone().resize(40, 40, { fit: "inside" });
      const [webp, smallWebp] = await Promise.all([
        icon.webp(ICON).toBuffer(),
        small.webp(ICON).toBuffer(),
      ]);
      await write("icons", id, webp);
      await write("smallIcons", id, smallWebp);
    },

    async saveSplash(
      champion: Pick<ChampionData, "id" | "key">,
      skinNum: number,
    ) {
      const webp = await downloadSplash(splashUrl(champion.id, skinNum)).catch(
        (err: unknown) => clientSplash(champion, skinNum, err),
      );
      await write("splash", `${champion.id}_${skinNum}`, webp);
    },

    async saveAbilityIcon(
      championId: string,
      { key, iconUrl }: { key: string; iconUrl: string },
    ) {
      await write(
        "abilities",
        `${championId}_${key}`,
        await downloadIcon(iconUrl),
      );
    },

    async saveItemIcon({
      itemId,
      iconUrl,
    }: Pick<ItemData, "itemId" | "iconUrl">) {
      await write("items", String(itemId), await downloadIcon(iconUrl));
    },

    /** The files, relative to the root, that `names` lack in a folder. */
    async missing(folder: ImageFolder, names: string[]): Promise<string[]> {
      const checked = await Promise.all(
        names
          .flatMap((name) => files(folder, name))
          .map(async (file) => ({
            file,
            found: await fsp.access(path.join(root, file)).then(
              () => true,
              () => false,
            ),
          })),
      );
      return checked.filter(({ found }) => !found).map(({ file }) => file);
    },
  };
}

export type ImageStore = ReturnType<typeof createImageStore>;

export const images = createImageStore(path.resolve(__dirname, "../../../.."));
