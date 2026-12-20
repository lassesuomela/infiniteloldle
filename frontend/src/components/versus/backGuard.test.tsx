import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBackHandler, useBackTrap } from "./backGuard";

function Page({
  isActive = true,
  onBack,
  onClose,
}: {
  isActive?: boolean;
  onBack: () => void;
  onClose?: (() => void) | null;
}) {
  useBackTrap(isActive, onBack);
  useBackHandler(onClose ?? null);
  return null;
}

const pressBack = () => {
  act(() => {
    history.back();
  });
  // jsdom delivers popstate after the traversal.
  return new Promise((resolve) => setTimeout(resolve, 20));
};

beforeEach(() => {
  history.replaceState(null, "", "/game/versus");
});

afterEach(() => {
  cleanup();
});

describe("useBackTrap", () => {
  it("catches Back, and the next one too", async () => {
    const onBack = vi.fn();
    render(<Page onBack={onBack} />);
    const depth = history.length;

    await pressBack();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(location.pathname).toBe("/game/versus");

    await pressBack();
    expect(onBack).toHaveBeenCalledTimes(2);
    expect(history.length).toBe(depth);
  });

  it("hands Back to the newest handler before the page's own", async () => {
    const onBack = vi.fn();
    const onClose = vi.fn();
    const view = render(<Page onBack={onBack} onClose={onClose} />);

    await pressBack();
    expect(onClose).toHaveBeenCalledOnce();
    expect(onBack).not.toHaveBeenCalled();

    view.rerender(<Page onBack={onBack} onClose={null} />);
    await pressBack();
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("does nothing while inactive", async () => {
    const onBack = vi.fn();
    const before = history.length;
    render(<Page isActive={false} onBack={onBack} />);
    expect(history.length).toBe(before);
  });

  it("takes its entry back when it stops, so Back leaves again", async () => {
    const onBack = vi.fn();
    const view = render(<Page onBack={onBack} />);
    expect(history.state).toMatchObject({ vsTrap: true });

    view.rerender(<Page isActive={false} onBack={onBack} />);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(history.state).not.toMatchObject({ vsTrap: true });
    expect(onBack).not.toHaveBeenCalled();
  });

  it("waits for the first touch where browsers would skip the entry", async () => {
    vi.stubGlobal("navigator", { userActivation: { hasBeenActive: false } });
    const onBack = vi.fn();
    render(<Page onBack={onBack} />);
    expect(history.state).not.toMatchObject({ vsTrap: true });

    act(() => {
      window.dispatchEvent(new Event("pointerdown"));
    });

    expect(history.state).toMatchObject({ vsTrap: true });
    vi.unstubAllGlobals();
  });
});
