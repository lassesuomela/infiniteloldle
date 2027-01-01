import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ScoreBoardData from "./ScoreBoardData";
import api from "../../utils/api";

vi.mock("../../utils/api");

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const player = (nickname: string, country: string | null) => ({
  nickname,
  prestige: 0,
  score: 10,
  country,
  timestamp: "2026-12-01",
});

describe("ScoreBoardData", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("ResizeObserver", ResizeObserverStub);
    vi.mocked(api.get).mockResolvedValue({
      data: {
        status: "success",
        player_count: 3,
        registered_count: 3,
        scores: [
          player("alpha", "FI"),
          player("beta", "SE"),
          player("gamma", "FI"),
        ],
      },
    });
  });

  afterEach(() => {
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

  const placeholders = () =>
    document.querySelectorAll('tbody tr[aria-hidden="true"]');

  it("holds the place of the top 10 until the scores arrive", async () => {
    render(<ScoreBoardData />);

    expect(placeholders()).toHaveLength(10);
    await screen.findByText("gamma");
    expect(placeholders()).toHaveLength(0);
  });

  it("drops the placeholder rows when the scores can't be loaded", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.mocked(api.get).mockRejectedValue(new Error("down"));
    render(<ScoreBoardData />);

    await waitFor(() => expect(placeholders()).toHaveLength(0));
  });

  it("shows a single country tooltip when hovering a flag", async () => {
    const user = userEvent.setup();
    render(<ScoreBoardData />);
    await screen.findByText("gamma");

    const flags = document.querySelectorAll(
      '[data-tooltip-id="country-tooltip"]',
    );
    expect(flags).toHaveLength(3);

    const sweden = document.querySelector('[data-tooltip-content="Sweden"]');
    expect(sweden).not.toBeNull();
    await user.hover(sweden as Element);

    await waitFor(() =>
      expect(screen.getByRole("tooltip").textContent).toBe("Sweden"),
    );
    expect(document.querySelectorAll("#country-tooltip")).toHaveLength(1);
  });
});
