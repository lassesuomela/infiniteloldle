import { createPictureCache } from "../../../services/versus/pictureCache";
import { createRenderQueue } from "../../../services/versus/renderQueue";

const URGENT = { isUrgent: true };
const picture = (bytes: number) => ({ stages: [Buffer.alloc(bytes)] });

const setup = (options: { maxBytes?: number; ttlMs?: number } = {}) => {
  const cache = createPictureCache(options);
  const rendered: string[] = [];
  const get = (key: string, bytes = 10) =>
    cache.get(key, { ...URGENT }, async () => {
      rendered.push(key);
      return picture(bytes);
    });
  return { cache, rendered, get };
};

afterEach(() => jest.useRealTimers());

describe("the picture cache", () => {
  it("renders a picture once", async () => {
    const { rendered, get } = setup();
    const first = await get("a");
    const second = await get("a");

    expect(first.isHit).toBe(false);
    expect(second).toEqual({ picture: first.picture, isHit: true });
    await get("b");
    expect(rendered).toEqual(["a", "b"]);
  });

  it("renders once for rooms that ask at the same moment", async () => {
    const { rendered, get } = setup();
    const [first, second] = await Promise.all([get("a"), get("a")]);

    expect(second.picture).toBe(first.picture);
    expect(rendered).toEqual(["a"]);
  });

  it("doesn't keep a render that failed", async () => {
    const { cache, rendered, get } = setup();
    const fail = () =>
      cache.get("a", { ...URGENT }, async () => {
        throw new Error("bad picture");
      });
    const results = await Promise.allSettled([fail(), get("a")]);
    expect(results.map(({ status }) => status)).toEqual([
      "rejected",
      "rejected",
    ]);

    await expect(get("a")).resolves.toMatchObject({ isHit: false });
    expect(rendered).toEqual(["a"]);
  });

  it("drops the least recently used pictures above its size", async () => {
    const { cache, rendered, get } = setup({ maxBytes: 30 });
    await get("a");
    await get("b");
    await get("c");
    await get("a");
    await get("d");
    expect(cache.bytes()).toBe(30);

    rendered.length = 0;
    await get("a");
    await get("c");
    await get("d");
    expect(rendered).toEqual([]);
    await get("b");
    expect(rendered).toEqual(["b"]);
  });

  it("doesn't keep a picture larger than the whole cache", async () => {
    const { cache, get } = setup({ maxBytes: 30 });
    await expect(get("huge", 31)).resolves.toMatchObject({ isHit: false });
    expect(cache.bytes()).toBe(0);
  });

  it("renders a picture again when it has expired, however often it is used", async () => {
    jest.useFakeTimers();
    const { cache, rendered, get } = setup({ ttlMs: 1000 });
    await get("a");
    jest.advanceTimersByTime(999);
    await get("a");
    expect(rendered).toEqual(["a"]);

    jest.advanceTimersByTime(1);
    await get("a");
    expect(rendered).toEqual(["a", "a"]);
    expect(cache.bytes()).toBe(10);
  });

  describe("with a store", () => {
    const withStore = () => {
      const files = new Map<string, { stages: Buffer[] }>();
      const store = {
        read: jest.fn(async (key: string) => files.get(key) ?? null),
        write: jest.fn(async (key: string, made: { stages: Buffer[] }) => {
          files.set(key, made);
        }),
      };
      const cache = createPictureCache({ store });
      const render = jest.fn(async () => picture(10));
      const get = (key: string) => cache.get(key, { ...URGENT }, render);
      return { cache, files, store, render, get };
    };

    it("stores what it renders", async () => {
      const { files, get } = withStore();
      const { picture: made } = await get("a");
      expect(files.get("a")).toBe(made);
    });

    it("takes a stored picture instead of rendering it", async () => {
      const { files, store, render, get } = withStore();
      const saved = picture(10);
      files.set("a", saved);

      await expect(get("a")).resolves.toEqual({ picture: saved, isHit: true });
      await get("a");

      expect(render).not.toHaveBeenCalled();
      expect(store.read).toHaveBeenCalledTimes(1);
    });

    it("still serves the picture when it can't be stored or read", async () => {
      const { store, get } = withStore();
      store.read.mockRejectedValue(new Error("bad disk"));
      store.write.mockRejectedValue(new Error("full disk"));

      await expect(get("a")).resolves.toMatchObject({ isHit: false });
    });

    it("keeps pictures made ahead out of memory", async () => {
      const { cache, files, render } = withStore();
      await cache.save("a", render);
      expect(files.has("a")).toBe(true);
      expect(cache.bytes()).toBe(0);
    });

    it("says when a picture made ahead can't be stored", async () => {
      const { cache, store, render } = withStore();
      store.write.mockRejectedValue(new Error("full disk"));
      await expect(cache.save("a", render)).rejects.toThrow("full disk");
    });
  });

  describe("while a picture made early waits in the queue", () => {
    const waiting = () => {
      const cache = createPictureCache({
        queue: createRenderQueue({ slots: 2, earlySlots: 1 }),
      });
      const started: string[] = [];
      const get = (key: string, job: { isUrgent: boolean }) => {
        void cache.get(key, job, () => {
          started.push(key);
          return new Promise(() => undefined);
        });
      };
      get("rendering", { isUrgent: false });
      get("a", { isUrgent: false });
      expect(started).toEqual(["rendering"]);
      return { cache, started, get };
    };

    it("moves it up for a room that needs it now", () => {
      const { started, get } = waiting();
      get("a", { isUrgent: true });
      expect(started).toEqual(["rendering", "a"]);
    });

    it("moves it up when the round of a room sharing it is due", () => {
      const { cache, started, get } = waiting();
      const job = { isUrgent: false };
      get("a", job);
      expect(started).toEqual(["rendering"]);

      cache.hurry(job);
      expect(started).toEqual(["rendering", "a"]);
    });
  });
});
