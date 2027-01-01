import { mkdtemp, readdir, rm, truncate, writeFile } from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import { createPictureStore } from "../../../services/versus/pictureStore";

const KEY = "splash/Ahri_0.webp|smooth|false|false";
const picture = {
  stages: [Buffer.from("blurred"), Buffer.from("softer"), Buffer.from("sharp")],
};

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "pictures-"));
});

afterEach(() => rm(dir, { recursive: true }));

const onlyFile = async () => {
  const [file] = await readdir(dir);
  if (!file) throw new Error("Nothing was stored");
  return path.join(dir, file);
};

describe("the picture store", () => {
  it("gives back a picture after a restart", async () => {
    await createPictureStore(dir).write(KEY, picture);

    await expect(createPictureStore(dir).read(KEY)).resolves.toEqual(picture);
  });

  it("has nothing for a picture it was never given", async () => {
    const store = createPictureStore(path.join(dir, "not-made-yet"));

    await expect(store.read(KEY)).resolves.toBeNull();
    await expect(store.list()).resolves.toEqual([]);
  });

  it("makes its folder", async () => {
    const store = createPictureStore(path.join(dir, "a", "b"));
    await store.write(KEY, picture);

    await expect(store.read(KEY)).resolves.toEqual(picture);
  });

  it("replaces a picture and leaves no other files", async () => {
    const store = createPictureStore(dir);
    await store.write(KEY, picture);
    await store.write(KEY, { stages: [Buffer.from("new")] });

    await expect(store.read(KEY)).resolves.toEqual({
      stages: [Buffer.from("new")],
    });
    await expect(readdir(dir)).resolves.toHaveLength(1);
  });

  it.each([
    ["cut short", (file: string) => truncate(file, 20)],
    ["empty", (file: string) => truncate(file, 0)],
    ["not a picture", (file: string) => writeFile(file, "x".repeat(500))],
  ])("treats a file that is %s as missing", async (_label, damage) => {
    const store = createPictureStore(dir);
    await store.write(KEY, picture);
    await damage(await onlyFile());

    await expect(store.read(KEY)).resolves.toBeNull();
  });

  it("lists and removes what it holds", async () => {
    const store = createPictureStore(dir);
    await store.write(KEY, picture);

    const [entry] = await store.list();
    expect(entry?.file).toBe(store.fileOf(KEY));
    expect(Math.abs((entry?.savedAt ?? 0) - Date.now())).toBeLessThan(60_000);

    await store.remove(store.fileOf(KEY));
    await expect(store.list()).resolves.toEqual([]);
  });

  it("refuses to fill the disk", async () => {
    const store = createPictureStore(dir, {
      minFreeBytes: Number.MAX_SAFE_INTEGER,
    });

    await expect(store.write(KEY, picture)).rejects.toThrow("disk space");
    await expect(readdir(dir)).resolves.toEqual([]);
  });
});
