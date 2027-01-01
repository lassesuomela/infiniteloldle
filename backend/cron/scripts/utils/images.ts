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

/** A downloaded picture that isn't on disk yet. */
export type Picture = { folder: ImageFolder; name: string; webp: Buffer };

const SPLASH: WebpOptions = { quality: 90 };
const ICON: WebpOptions = { lossless: true };

const COMPARED_SIZE = 32;
// Mean difference per colour value, of 255. Between patches 15.15 and 16.24 the
// same art saved again stayed below 6, and new art was above 45.
const NEW_ART_DIFFERENCE = 15;

const thumbnail = (picture: Buffer): Promise<Buffer> =>
  sharp(picture)
    .flatten({ background: "#000000" })
    .resize(COMPARED_SIZE, COMPARED_SIZE, { fit: "fill" })
    .toColourspace("srgb")
    .raw()
    .toBuffer();

async function isNewArt(before: Buffer, after: Buffer): Promise<boolean> {
  const [a, b] = await Promise.all([thumbnail(before), thumbnail(after)]);
  const total = a.reduce(
    (sum, value, index) => sum + Math.abs(value - b.readUInt8(index)),
    0,
  );
  return total / a.length > NEW_ART_DIFFERENCE;
}

const readIfPresent = (file: string): Promise<Buffer | null> =>
  fsp.readFile(file).catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") return null;
    throw err;
  });

/** Downloads pictures and keeps them as webp under `root`, the repository. */
export function createImageStore(root: string) {
  const files = (folder: ImageFolder, name: string) =>
    FOLDERS[folder].map((directory) => `${directory}/${name}.webp`);

  // Renamed into place, so an interrupted run leaves no half-written picture.
  const write = async (pictures: Picture[]) => {
    for (const { folder, name, webp } of pictures) {
      for (const file of files(folder, name)) {
        const target = path.join(root, file);
        await fsp.mkdir(path.dirname(target), { recursive: true });
        await fsp.writeFile(`${target}.tmp`, webp);
        await fsp.rename(`${target}.tmp`, target);
      }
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

  const fetchIcon = async ({
    id,
    iconUrl,
  }: Pick<ChampionData, "id" | "iconUrl">): Promise<Picture[]> => {
    const icon = sharp(await getBuffer(iconUrl));
    const small = icon.clone().resize(40, 40, { fit: "inside" });
    const [webp, smallWebp] = await Promise.all([
      icon.webp(ICON).toBuffer(),
      small.webp(ICON).toBuffer(),
    ]);
    return [
      { folder: "icons", name: id, webp },
      { folder: "smallIcons", name: id, webp: smallWebp },
    ];
  };

  const fetchSplash = async (
    champion: Pick<ChampionData, "id" | "key">,
    skinNum: number,
  ): Promise<Picture[]> => {
    const webp = await downloadSplash(splashUrl(champion.id, skinNum)).catch(
      (err: unknown) => clientSplash(champion, skinNum, err),
    );
    return [{ folder: "splash", name: `${champion.id}_${skinNum}`, webp }];
  };

  const fetchAbilityIcon = async (
    championId: string,
    { key, iconUrl }: { key: string; iconUrl: string },
  ): Promise<Picture[]> => [
    {
      folder: "abilities",
      name: `${championId}_${key}`,
      webp: await downloadIcon(iconUrl),
    },
  ];

  return {
    fetchIcon,
    fetchSplash,
    fetchAbilityIcon,
    write,

    /**
     * Whether a saved copy shows other art. False without a saved copy, as
     * there is nothing to compare with.
     */
    async hasChanged({ folder, name, webp }: Picture): Promise<boolean> {
      const copies = await Promise.all(
        files(folder, name).map((file) => readIfPresent(path.join(root, file))),
      );
      const changed = await Promise.all(
        copies.map(async (copy) => copy !== null && isNewArt(copy, webp)),
      );
      return changed.includes(true);
    },

    async saveIcon(champion: Parameters<typeof fetchIcon>[0]) {
      await write(await fetchIcon(champion));
    },

    async saveSplash(...splash: Parameters<typeof fetchSplash>) {
      await write(await fetchSplash(...splash));
    },

    async saveAbilityIcon(...ability: Parameters<typeof fetchAbilityIcon>) {
      await write(await fetchAbilityIcon(...ability));
    },

    async saveItemIcon({
      itemId,
      iconUrl,
    }: Pick<ItemData, "itemId" | "iconUrl">) {
      const webp = await downloadIcon(iconUrl);
      await write([{ folder: "items", name: String(itemId), webp }]);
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
