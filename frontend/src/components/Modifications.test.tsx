import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { beforeAll, describe, expect, it, vi } from "vitest";
import store from "../store/store";
import Modifications from "./Modifications";

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

describe("Modifications", () => {
  beforeAll(() => {
    vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  });

  it("toggling colorblind mode updates the store and localStorage", async () => {
    const user = userEvent.setup();
    render(
      <Provider store={store}>
        <Modifications />
      </Provider>,
    );

    const opener = document.querySelector(
      '[data-tooltip-content="Modifications"]',
    );
    expect(opener).not.toBeNull();
    await user.click(opener as Element);

    const toggle = await screen.findByRole("button", { name: "Off" });
    await user.click(toggle);

    expect(store.getState().colorBlindReducer.isColorBlindMode).toBe(true);
    expect(localStorage.getItem("isColorBlindMode")).toBe("true");
    expect(screen.getByRole("button", { name: "On" }).textContent).toBe("On");
  });
});
