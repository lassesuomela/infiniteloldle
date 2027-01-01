import { act, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toggleMonochrome } from "../../../../store/monochromeSlice";
import { toggleRandomRotate } from "../../../../store/randomRotateSlice";
import { createTestStore, renderWithStore } from "../../testStore";
import GuessImage from "./GuessImage";

const props = {
  id: "spriteImg",
  src: "/items/1.webp",
  alt: "Item sprite.",
  guessCount: 0,
  isSolved: false,
};

const image = () => screen.getByAltText("Item sprite.");

describe("GuessImage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.each([
    [0, "blur(1.000em)"],
    [1, "blur(0.600em)"],
    [3, "blur(0.216em)"],
  ])("blurs by 0.6^%i em", (guessCount, filter) => {
    renderWithStore(<GuessImage {...props} guessCount={guessCount} />);
    expect(image().style.filter).toBe(filter);
    expect(image()).toHaveAttribute("src", "/items/1.webp");
  });

  it("removes every filter once solved, also with monochrome on", () => {
    const store = createTestStore();
    store.dispatch(toggleMonochrome());
    renderWithStore(<GuessImage {...props} isSolved />, store);
    expect(image().style.filter).toBe("");

    act(() => {
      store.dispatch(toggleMonochrome());
      store.dispatch(toggleMonochrome());
    });
    expect(image().style.filter).toBe("");
  });

  it("renders without a src, and without a React warning, before loading", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    renderWithStore(<GuessImage {...props} src="" />);
    expect(image()).not.toHaveAttribute("src");
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it("follows the monochrome and rotate settings", () => {
    const store = createTestStore();
    renderWithStore(<GuessImage {...props} />, store);
    expect(image().style.transform).toBe("");

    act(() => {
      store.dispatch(toggleMonochrome());
      store.dispatch(toggleRandomRotate());
    });
    expect(image().style.filter).toBe("blur(1.000em) grayscale(1)");
    expect(image().style.transform).toBe("rotate(180deg)");
  });
  it("takes its blur length when given, keeping the settings", () => {
    const store = createTestStore();
    store.dispatch(toggleMonochrome());
    renderWithStore(<GuessImage {...props} blurLength="1.250cqw" />, store);
    expect(image().style.filter).toBe("blur(1.250cqw) grayscale(1)");
  });

  it("can ignore the player's own settings, as versus does", () => {
    const store = createTestStore();
    store.dispatch(toggleMonochrome());
    store.dispatch(toggleRandomRotate());
    renderWithStore(
      <GuessImage {...props} blurLength="1.250cqw" ignoreOwnSettings />,
      store,
    );
    expect(image().style.filter).toBe("blur(1.250cqw)");
    expect(image().style.transform).toBe("");
  });
});
