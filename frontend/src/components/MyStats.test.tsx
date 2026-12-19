import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MyStats from "./MyStats";

const valueOf = (heading: string) =>
  screen.getByRole("heading", { name: heading }).nextElementSibling;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("MyStats", () => {
  it("says there is no data without a token", () => {
    render(<MyStats />);

    expect(screen.getByRole("heading")).toHaveTextContent("No data available");
  });

  it("totals the stats stored for each day", () => {
    const today = new Date().toISOString().split("T")[0] ?? "";
    const perDay = (first: number, second: number) =>
      JSON.stringify({
        "2026-01-01": { value: first },
        [today]: { value: second },
      });
    localStorage.setItem("token", "token");
    localStorage.setItem("gamesPlayed", perDay(3, 1));
    localStorage.setItem("triesPerDay", perDay(14, 6));
    localStorage.setItem("firstTriesPerDay", perDay(1, 0));
    localStorage.setItem("scorePerDay", perDay(5, 2));

    render(<MyStats />);

    expect(valueOf("Total games played")).toHaveTextContent("4");
    expect(valueOf("Total guesses")).toHaveTextContent("20");
    expect(valueOf("Average guesses per game")).toHaveTextContent("5");
    expect(valueOf("Total first tries")).toHaveTextContent("1");
    expect(valueOf("First tries rate")).toHaveTextContent("25 %");
  });
});
