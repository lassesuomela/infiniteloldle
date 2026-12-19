import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Settings from "./Settings";
import api from "../../utils/api";

vi.mock("../../utils/api");

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const flush = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

describe("Settings reroll", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("ResizeObserver", ResizeObserverStub);
    localStorage.setItem("token", "t".repeat(64));
    localStorage.setItem(
      "championGuessHistory",
      JSON.stringify([
        [{ guessedChampion: "ChampA", championKey: "ChampA" }, {}],
        [{ guessedChampion: "ChampB", championKey: "ChampB" }, {}],
      ]),
    );
    localStorage.setItem(
      "skinGuessHistory",
      JSON.stringify([{ key: "x", isCorrect: false, name: "x" }]),
    );
    vi.mocked(api.put).mockResolvedValue({ data: { status: "success" } });
  });

  afterEach(() => {
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

  it("rerolling the champion from settings clears championGuessHistory", async () => {
    const skinHistory = localStorage.getItem("skinGuessHistory");
    const user = userEvent.setup();
    render(<Settings />);

    await user.click(screen.getByRole("button", { name: "settings" }));
    await user.click(await screen.findByRole("button", { name: "Champion" }));

    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.put).mock.calls[0]?.[0]).toBe("/user/champion");
    await flush();

    expect(api.put).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("championGuessHistory")).toBe("[]");
    expect(localStorage.getItem("skinGuessHistory")).toBe(skinHistory);
  });
});

describe("Settings token import", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("ResizeObserver", ResizeObserverStub);
    localStorage.setItem("token", "o".repeat(64));
    vi.mocked(api.get).mockResolvedValue({ data: { status: "error" } });
  });

  afterEach(() => {
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

  it("validates the imported token, not the stored one", async () => {
    const user = userEvent.setup();
    render(<Settings />);

    await user.click(screen.getByRole("button", { name: "settings" }));
    await user.click(await screen.findByRole("button", { name: "Import" }));
    await user.type(screen.getByPlaceholderText("Token here"), "n".repeat(64));
    // "Save" also names the nickname button, which comes first.
    const save = screen.getAllByRole("button", { name: "Save" })[1];
    await user.click(save as HTMLElement);

    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1));
    expect(api.get).toHaveBeenCalledWith("/user", {
      headers: { authorization: "Bearer " + "n".repeat(64) },
    });
  });
});
