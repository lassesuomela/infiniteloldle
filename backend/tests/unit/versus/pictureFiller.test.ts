import {
  createPictureFiller,
  type FillerPicture,
} from "../../../services/versus/pictureFiller";

const DAY_MS = 86_400_000;
const NOW = 100 * DAY_MS;

const modifiers = {
  monochrome: false,
  flipped: false,
  blur: "smooth",
} as const;

const setup = (keys: string[], stored: Record<string, number> = {}) => {
  const files = new Map(Object.entries(stored));
  const made: string[] = [];
  const state = { isIdle: true, broken: "", isFull: false };
  const filler = createPictureFiller({
    store: {
      fileOf: (key) => key,
      list: async () =>
        [...files].map(([file, savedAt]) => ({ file, savedAt })),
      remove: async (file) => void files.delete(file),
    },
    list: async (): Promise<FillerPicture[]> =>
      keys.map((key) => ({ key, asset: { kind: "none" }, modifiers })),
    save: async ({ key }) => {
      if (state.isFull) throw new Error("no disk space");
      if (key === state.broken) return false;
      made.push(key);
      files.set(key, Date.now());
      return true;
    },
    isIdle: () => state.isIdle,
  });
  return { filler, files, made, state };
};

beforeEach(() => jest.useFakeTimers({ now: NOW }));
afterEach(() => jest.useRealTimers());

const finish = async (pass: Promise<void>) => {
  await jest.advanceTimersByTimeAsync(60_000);
  await pass;
};

describe("filling the picture store", () => {
  it("makes only the pictures that are missing", async () => {
    const { filler, made } = setup(["a", "b", "c"], { b: NOW });
    await finish(filler.fill());
    expect(made).toEqual(["a", "c"]);
  });

  it("waits while a game needs the renderer", async () => {
    const { filler, made, state } = setup(["a"]);
    state.isIdle = false;
    const pass = filler.fill();
    await jest.advanceTimersByTimeAsync(10_000);
    expect(made).toEqual([]);

    state.isIdle = true;
    await finish(pass);
    expect(made).toEqual(["a"]);
  });

  it("goes on after a picture that can't be made", async () => {
    const { filler, made, state } = setup(["a", "b"]);
    state.broken = "a";
    await finish(filler.fill());
    expect(made).toEqual(["b"]);
  });

  it("gives up for now when nothing can be stored", async () => {
    const { filler, files, state } = setup(["a", "b"]);
    state.isFull = true;
    await finish(filler.fill());
    expect(files.size).toBe(0);
  });

  it("stops when told to", async () => {
    const { filler, made, state } = setup(["a", "b"]);
    state.isIdle = false;
    const pass = filler.fill();
    filler.stop();
    state.isIdle = true;
    await finish(pass);
    expect(made).toEqual([]);
  });
});

describe("the nightly refresh", () => {
  it("replaces the oldest seventh and adds what is new", async () => {
    const keys = Array.from({ length: 14 }, (_, n) => `p${n}`);
    const stored = Object.fromEntries(
      keys.map((key, n) => [key, NOW - n * 1000]),
    );
    const { filler, made } = setup([...keys, "new"], stored);
    await finish(filler.refresh());
    // 15 pictures, rounded up.
    expect(made.toSorted()).toEqual(["new", "p11", "p12", "p13"]);
  });

  it("has replaced everything after a week", async () => {
    const keys = Array.from({ length: 20 }, (_, n) => `p${n}`);
    const { filler, files } = setup(
      keys,
      Object.fromEntries(keys.map((key) => [key, NOW - DAY_MS])),
    );
    for (let night = 0; night < 7; night++) {
      // oxlint-disable-next-line no-await-in-loop
      await finish(filler.refresh());
    }
    expect([...files.values()].every((savedAt) => savedAt >= NOW)).toBe(true);
  });

  it("removes other files once they are a week old", async () => {
    const { filler, files } = setup(["a"], {
      a: NOW,
      "leftover, old": NOW - 7 * DAY_MS,
      "leftover, new": NOW - 6 * DAY_MS,
    });
    await finish(filler.refresh());
    expect([...files.keys()].toSorted()).toEqual(["a", "leftover, new"]);
  });
});
