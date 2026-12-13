import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axios from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Config from "../configs/config";
import Settings from "./Settings";

vi.mock("axios");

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
    vi.mocked(axios.put).mockResolvedValue({ data: { status: "success" } });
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

    await waitFor(() => expect(axios.put).toHaveBeenCalledTimes(1));
    expect(vi.mocked(axios.put).mock.calls[0]?.[0]).toBe(
      Config.url + "/user/champion",
    );
    await flush();

    expect(axios.put).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("championGuessHistory")).toBe("[]");
    expect(localStorage.getItem("skinGuessHistory")).toBe(skinHistory);
  });
});
