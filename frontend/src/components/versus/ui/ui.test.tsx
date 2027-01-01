import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestStore, renderWithStore } from "../../games/testStore";
import { Dialog, Overlay, RoomTools, ScreenTitle } from "./ui";

afterEach(cleanup);

function Harness({ onClose = () => {} }: { onClose?: () => void }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)}>
        Open
      </button>
      <button type="button">Behind</button>
      {isOpen && (
        <Overlay
          title="Sure?"
          onClose={() => {
            onClose();
            setIsOpen(false);
          }}
        >
          <button type="button">First</button>
          <button type="button">Last</button>
        </Overlay>
      )}
    </>
  );
}

describe("Overlay", () => {
  it("is a labelled modal dialog that takes focus", async () => {
    render(<Harness />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Open" }));
    const dialog = screen.getByRole("dialog", { name: "Sure?" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveFocus();
  });

  it("keeps Tab and Shift+Tab inside", async () => {
    render(<Harness />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Open" }));

    await user.tab();
    expect(screen.getByRole("button", { name: "First" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Last" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "First" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Last" })).toHaveFocus();
  });

  it("pulls focus back when it strays outside", async () => {
    render(<Harness />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Open" }));

    screen.getByRole("button", { name: "Behind" }).focus();

    expect(screen.getByRole("dialog")).toHaveFocus();
  });

  it("closes on Escape and gives focus back to what opened it", async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    const user = userEvent.setup();
    const opener = screen.getByRole("button", { name: "Open" });
    await user.click(opener);

    await user.keyboard("{Escape}");

    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(opener).toHaveFocus();
  });

  it("stays open on Escape when it can't be dismissed", async () => {
    render(
      <Dialog className="x" label="Waiting">
        <button type="button">Leave</button>
      </Dialog>,
    );
    await userEvent.setup().keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "Waiting" })).toBeInTheDocument();
  });
});

describe("ScreenTitle", () => {
  it("is the page's heading, and takes focus when nothing has it", () => {
    render(<ScreenTitle>Lobby</ScreenTitle>);
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });

  it("leaves focus alone when something has it", () => {
    render(
      <>
        <input aria-label="Message" ref={(input) => input?.focus()} />
        <ScreenTitle>Lobby</ScreenTitle>
      </>,
    );
    expect(screen.getByLabelText("Message")).toHaveFocus();
  });
});

describe("RoomTools", () => {
  it("offers the modifications menu, with only the colorblind setting", async () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    const store = createTestStore();
    renderWithStore(<RoomTools />, store);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Modifications" }));
    expect(screen.queryByRole("button", { name: "Monochrome" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Rotate" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Simplify resource" }),
    ).toBeNull();

    await user.click(await screen.findByRole("button", { name: "Off" }));
    expect(store.getState().colorBlindReducer.isColorBlindMode).toBe(true);
    expect(localStorage.getItem("isColorBlindMode")).toBe("true");
    localStorage.clear();
    vi.unstubAllGlobals();
  });
});
