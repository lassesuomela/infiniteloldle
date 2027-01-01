import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { configureStore } from "@reduxjs/toolkit";
import blurModeReducer from "../../store/blurModeSlice";
import colorBlindReducer from "../../store/colorBlindSlice";
import hideResourceReducer from "../../store/hideResourceSlice";
import monochromeReducer from "../../store/monochromeSlice";
import randomRotateReducer from "../../store/randomRotateSlice";
import Modifications from "./Modifications";

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const makeStore = () =>
  configureStore({
    reducer: {
      colorBlindReducer,
      blurModeReducer,
      hideResourceReducer,
      monochromeReducer,
      randomRotateReducer,
    },
  });

let store = makeStore();

const openModal = async (
  user: ReturnType<typeof userEvent.setup>,
  props: { isOnlyColorBlind?: boolean } = {},
) => {
  render(
    <Provider store={store}>
      <Modifications {...props} />
    </Provider>,
  );
  const opener = document.querySelector(
    '[data-tooltip-content="Modifications"]',
  );
  expect(opener).not.toBeNull();
  await user.click(opener as Element);
};

const flags = () => ({
  isMonochrome: store.getState().monochromeReducer.isMonochrome,
  randomRotate: store.getState().randomRotateReducer.randomRotate,
  hideResource: store.getState().hideResourceReducer.hideResource,
});

describe("Modifications", () => {
  beforeAll(() => {
    vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  });

  beforeEach(() => {
    localStorage.clear();
    store = makeStore();
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("toggling colorblind mode updates the store and localStorage", async () => {
    const user = userEvent.setup();
    await openModal(user);

    const toggle = await screen.findByRole("button", { name: "Off" });
    await user.click(toggle);

    expect(store.getState().colorBlindReducer.isColorBlindMode).toBe(true);
    expect(localStorage.getItem("isColorBlindMode")).toBe("true");
    expect(screen.getByRole("button", { name: "On" }).textContent).toBe("On");
  });

  it("can offer colorblind mode alone", async () => {
    const user = userEvent.setup();
    await openModal(user, { isOnlyColorBlind: true });

    await user.click(await screen.findByRole("button", { name: "Off" }));

    expect(store.getState().colorBlindReducer.isColorBlindMode).toBe(true);
    expect(screen.queryByText("Difficulty")).toBeNull();
    for (const name of ["Monochrome", "Rotate", "Simplify resource"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });

  describe.each([
    ["Monochrome", "isMonochrome"],
    ["Rotate", "randomRotate"],
    ["Simplify resource", "hideResource"],
  ] as const)("%s button", (label, key) => {
    it("flips only its own flag and persists it", async () => {
      const user = userEvent.setup();
      await openModal(user);
      const before = flags();
      expect(before[key]).toBe(false);

      await user.click(await screen.findByRole("button", { name: label }));

      const expected = {
        isMonochrome: false,
        randomRotate: false,
        hideResource: false,
        [key]: true,
      };
      expect(flags()).toEqual(expected);
      for (const k of [
        "isMonochrome",
        "randomRotate",
        "hideResource",
      ] as const) {
        expect(localStorage.getItem(k)).toBe(k === key ? "true" : null);
      }
    });
  });
});
