import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { afterEach, describe, expect, it, vi } from "vitest";
import api from "../utils/api";
import Stats from "./Stats";

vi.mock("../utils/api");

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("Stats", () => {
  it("shows the versus section even when the other statistics fail", async () => {
    vi.mocked(api.get).mockImplementation(async (url) => {
      if (url === "/stats") {
        throw Object.assign(new Error("down"), {
          response: { data: { error: "No statistics" } },
        });
      }
      throw new Error("down");
    });

    render(
      <HelmetProvider>
        <Stats />
      </HelmetProvider>,
    );

    expect(await screen.findByText("No statistics")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Versus mode" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Versus statistics are not available."),
    ).toBeInTheDocument();
  });
});
