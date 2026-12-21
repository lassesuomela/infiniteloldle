import { beforeEach, describe, expect, it, vi } from "vitest";

type Action = { type: string };
type Slice<S> = {
  default: (state: S | undefined, action: Action) => S;
} & Record<string, unknown>;

const INIT: Action = { type: "@@INIT" };

type Loader = () => Promise<object>;

const load = async <S>(loader: Loader, stored: Record<string, string>) => {
  localStorage.clear();
  Object.entries(stored).forEach(([k, v]) => localStorage.setItem(k, v));
  vi.resetModules();
  const mod = (await loader()) as Slice<S>;
  const creator = (name: string) => mod[name] as () => Action;
  return { reducer: mod.default, creator };
};

const loadToggle = async <S>(
  loader: Loader,
  key: string,
  stateKey: string,
  action: string,
) => {
  const off = await load<S>(loader, {});
  expect(off.reducer(undefined, INIT)).toEqual({ [stateKey]: false });
  const on = await load<S>(loader, { [key]: "true" });
  const initial = on.reducer(undefined, INIT);
  expect(initial).toEqual({ [stateKey]: true });
  const flipped = on.reducer(initial, on.creator(action)());
  expect(flipped).toEqual({ [stateKey]: false });
  expect(on.reducer(flipped, on.creator(action)())).toEqual({
    [stateKey]: true,
  });
};

describe("settings slices", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("colorBlind slice reads its initial state from localStorage", async () => {
    const { reducer } = await load<{ isColorBlindMode: boolean }>(
      () => import("./colorBlindSlice"),
      { isColorBlindMode: "true" },
    );
    expect(reducer(undefined, INIT)).toEqual({ isColorBlindMode: true });
  });

  it("toggleColorBlind flips isColorBlindMode", async () => {
    const { reducer, creator } = await load<{ isColorBlindMode: boolean }>(
      () => import("./colorBlindSlice"),
      {},
    );
    const initial = reducer(undefined, INIT);
    expect(initial).toEqual({ isColorBlindMode: false });
    const on = reducer(initial, creator("toggleColorBlind")());
    expect(on).toEqual({ isColorBlindMode: true });
    expect(reducer(on, creator("toggleColorBlind")())).toEqual({
      isColorBlindMode: false,
    });
  });

  it("toggleHideResource flips hideResource", async () => {
    await loadToggle(
      () => import("./hideResourceSlice"),
      "hideResource",
      "hideResource",
      "toggleHideResource",
    );
  });

  it("toggleMonochrome flips isMonochrome", async () => {
    await loadToggle(
      () => import("./monochromeSlice"),
      "isMonochrome",
      "isMonochrome",
      "toggleMonochrome",
    );
  });

  it("toggleRandomRotate flips randomRotate", async () => {
    await loadToggle(
      () => import("./randomRotateSlice"),
      "randomRotate",
      "randomRotate",
      "toggleRandomRotate",
    );
  });

  it("blurMode defaults to 'default' and switches with setBlockyBlur/setDefaultBlur", async () => {
    const fresh = await load<{ blurMode: "default" | "blocky" }>(
      () => import("./blurModeSlice"),
      {},
    );
    const initial = fresh.reducer(undefined, INIT);
    expect(initial).toEqual({ blurMode: "default" });
    const blocky = fresh.reducer(initial, fresh.creator("setBlockyBlur")());
    expect(blocky).toEqual({ blurMode: "blocky" });
    expect(fresh.reducer(blocky, fresh.creator("setDefaultBlur")())).toEqual({
      blurMode: "default",
    });

    const stored = await load<{ blurMode: "default" | "blocky" }>(
      () => import("./blurModeSlice"),
      {
        blurMode: "blocky",
      },
    );
    expect(stored.reducer(undefined, INIT)).toEqual({ blurMode: "blocky" });
    const unknown = await load<{ blurMode: "default" | "blocky" }>(
      () => import("./blurModeSlice"),
      { blurMode: "pixelated" },
    );
    expect(unknown.reducer(undefined, INIT)).toEqual({ blurMode: "default" });
  });

  it("chat: remembers being hidden", async () => {
    const hidden = async (stored: Record<string, string>) => {
      const chat = await load<{ isHidden: boolean }>(
        () => import("./chatSlice"),
        stored,
      );
      return chat.reducer(undefined, INIT).isHidden;
    };
    expect(await hidden({})).toBe(false);
    expect(await hidden({ isChatHidden: "true" })).toBe(true);
  });

  it("store keeps the existing state keys", async () => {
    localStorage.clear();
    vi.resetModules();
    const { default: store } = await import("./store");
    expect(Object.keys(store.getState()).sort()).toEqual([
      "blurModeReducer",
      "chatReducer",
      "colorBlindReducer",
      "hideResourceReducer",
      "monochromeReducer",
      "randomRotateReducer",
    ]);
  });
});
