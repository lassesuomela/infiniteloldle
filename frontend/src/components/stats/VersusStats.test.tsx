import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VersusStatsResponse } from "../../types/api";
import api from "../../utils/api";
import VersusStats from "./VersusStats";

vi.mock("../../utils/api");

const HOUR = 3_600_000;
const quiet = {
  connections: 0,
  players: 0,
  rooms: 0,
  playing: 0,
  roomsCreated: 0,
  gamesStarted: 0,
  refused: 0,
};
// Noon local time, so the hours below stay on one local day everywhere.
const noon = new Date(2026, 11, 21, 12).getTime();
const hourAt = (back: number, values: Partial<typeof quiet> = {}) => ({
  hour: new Date(noon - back * HOUR).toISOString(),
  ...quiet,
  ...values,
});
const history = [
  hourAt(2, { connections: 9, players: 8, rooms: 3, playing: 2, refused: 2 }),
  hourAt(1),
  hourAt(0, { connections: 5, roomsCreated: 4, gamesStarted: 1, refused: 1 }),
];

const stats = (
  change: Partial<VersusStatsResponse> = {},
): VersusStatsResponse => ({
  status: "success",
  live: {
    connections: 14,
    players: 12,
    rooms: 4,
    playing: 2,
    lobbies: 1,
    finished: 1,
  },
  limits: { rooms: 500, connections: 2000 },
  peaks: {
    connections: { value: 61, at: new Date(noon).toISOString() },
    players: { value: 55, at: new Date(noon).toISOString() },
    rooms: { value: 18, at: new Date(noon).toISOString() },
    playing: { value: 0, at: null },
  },
  hourly: history,
  ...change,
});

const answers = (body: VersusStatsResponse) =>
  vi.mocked(api.get).mockResolvedValue({ data: body });

const tile = (label: string) =>
  within(screen.getByRole("region", { name: label }));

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
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe("VersusStats", () => {
  it("shows the numbers right now next to their peaks", async () => {
    answers(stats());
    render(<VersusStats />);
    await screen.findByRole("region", { name: "Connections" });

    expect(api.get).toHaveBeenCalledWith("/stats/versus");
    expect(tile("Connections").getByText("14")).toBeInTheDocument();
    expect(tile("Connections").getByText(/^Peak 61, /)).toBeInTheDocument();
    expect(tile("Players in rooms").getByText("12")).toBeInTheDocument();
    expect(tile("Open rooms").getByText("4")).toBeInTheDocument();
    expect(tile("Open rooms").getByText(/^Peak 18, /)).toBeInTheDocument();
    expect(tile("Rooms in play").getByText("2")).toBeInTheDocument();
    expect(tile("Rooms in play").getByText("No peak yet")).toBeInTheDocument();
    expect(
      screen.getByText("1 in the lobby, 1 showing results"),
    ).toBeInTheDocument();
  });

  it.each([
    [0, 0, "OK"],
    [399, 1599, "OK"],
    [400, 0, "Busy"],
    [0, 1600, "Busy"],
    [500, 0, "At capacity"],
    [0, 2000, "At capacity"],
  ])(
    "with %i rooms and %i connections says %s",
    async (rooms, connections, label) => {
      const body = stats();
      answers({ ...body, live: { ...body.live, rooms, connections } });
      render(<VersusStats />);

      expect(await screen.findByRole("status")).toHaveTextContent(label);
      expect(screen.getByRole("meter", { name: "Rooms" })).toHaveAttribute(
        "value",
        String(rooms),
      );
    },
  );

  it("adds up how often the server was full", async () => {
    answers(stats());
    render(<VersusStats />);

    expect(
      await screen.findByText(
        "Refused because the server was full (last 7 days): 3",
      ),
    ).toBeInTheDocument();
  });

  it("draws the charts, with their numbers in a table", async () => {
    answers(stats());
    render(<VersusStats />);

    await screen.findByRole("table", { hidden: true });
    for (const name of [
      "Players and connections",
      "Rooms",
      "Activity per day",
    ]) {
      expect(screen.getByRole("heading", { name })).toBeInTheDocument();
    }
    // The header and the two hours that had something in them, newest first.
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows).toHaveLength(3);
    expect(
      within(rows[1] as HTMLElement)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["5", "0", "0", "0", "4", "1", "1"]);
  });

  it("says so when there has been no activity", async () => {
    answers(stats({ hourly: [hourAt(1), hourAt(0)] }));
    render(<VersusStats />);

    expect(
      await screen.findByText("No versus activity in the last 7 days."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Activity per day" }),
    ).not.toBeInTheDocument();
  });

  it("says so when the request fails", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("down"));
    render(<VersusStats />);

    expect(
      await screen.findByText("Versus statistics are not available."),
    ).toBeInTheDocument();
  });

  it("treats an error body like a failed request", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: { status: "error", message: "nope" },
    });
    render(<VersusStats />);

    expect(
      await screen.findByText("Versus statistics are not available."),
    ).toBeInTheDocument();
  });

  it("refreshes every 30 seconds and keeps the numbers if that fails", async () => {
    vi.useFakeTimers();
    answers(stats());
    render(<VersusStats />);
    await act(() => vi.advanceTimersByTimeAsync(0));

    const body = stats();
    answers({ ...body, live: { ...body.live, connections: 33 } });
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(tile("Connections").getByText("33")).toBeInTheDocument();

    vi.mocked(api.get).mockRejectedValue(new Error("down"));
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(tile("Connections").getByText("33")).toBeInTheDocument();
    expect(
      screen.getByText("Could not refresh. These are the last numbers."),
    ).toBeInTheDocument();
  });

  it("stops asking once it is gone", async () => {
    vi.useFakeTimers();
    answers(stats());
    const { unmount } = render(<VersusStats />);
    await act(() => vi.advanceTimersByTimeAsync(0));

    unmount();
    await vi.advanceTimersByTimeAsync(90_000);

    expect(api.get).toHaveBeenCalledTimes(1);
  });
});
