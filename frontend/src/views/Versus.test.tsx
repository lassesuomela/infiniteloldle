import { act, cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { io } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithStore } from "../components/games/testStore";
import { FakeSocket } from "../components/versus/testing/fakeSocket";
import { roomView, round } from "../components/versus/testing/testData";
import Versus from "./Versus";

vi.mock("socket.io-client", () => ({ io: vi.fn() }));

let socket = new FakeSocket();

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("token", "secret");
  socket = new FakeSocket();
  vi.mocked(io).mockImplementation(
    () => socket as unknown as ReturnType<typeof io>,
  );
});

afterEach(async () => {
  vi.useRealTimers();
  cleanup();
  vi.mocked(io).mockReset();
  // Leaving a room takes its Back entry off the history, a moment later.
  await new Promise((resolve) => setTimeout(resolve, 20));
  history.replaceState(null, "", "/");
});

function CurrentPath() {
  return <output aria-label="path">{useLocation().pathname}</output>;
}

function setup(path = "/game/versus") {
  const onRoomChange = vi.fn();
  renderWithStore(
    <HelmetProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/game/versus/:code?"
            element={<Versus onRoomChange={onRoomChange} />}
          />
        </Routes>
        <CurrentPath />
      </MemoryRouter>
    </HelmetProvider>,
  );
  const fire = (event: string, ...args: unknown[]) =>
    act(() => socket.fire(event, ...args));
  return { fire, onRoomChange, user: userEvent.setup() };
}

const pressBack = async () => {
  act(() => {
    history.back();
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
};

const path = () => screen.getByRole("status", { name: "path" });

// As after reloading the page in a room.
function inRoom() {
  sessionStorage.setItem("versusRoomCode", "QX7K2M9P");
  const page = setup();
  page.fire("connect");
  return page;
}

const createButton = () => screen.getByRole("button", { name: "Create lobby" });

describe("without a player profile", () => {
  it("says one is needed and doesn't connect", () => {
    localStorage.removeItem("token");
    localStorage.setItem("userDeleted", "true");
    setup();
    expect(
      screen.getByText("You need a player profile to play versus"),
    ).toBeInTheDocument();
    expect(io).not.toHaveBeenCalled();
  });

  it("shows a first visitor the page while their profile is created", () => {
    localStorage.removeItem("token");
    setup();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Multiplayer League of Legends guessing game",
    );
    expect(createButton()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Join" })).toBeDisabled();
    expect(
      screen.getByText("Setting up your player profile…"),
    ).toBeInTheDocument();
    expect(io).not.toHaveBeenCalled();
  });

  it("waits while a first visitor's profile is created", () => {
    localStorage.removeItem("token");
    setup("/game/versus/QX7K2M9P");
    expect(
      screen.getByText("Setting up your player profile…"),
    ).toBeInTheDocument();
    expect(io).not.toHaveBeenCalled();
  });
});

describe("search engines", () => {
  const head = (selector: string) => document.head.querySelector(selector);

  it("get a title, description, canonical address and app details", () => {
    setup();
    expect(document.title).toBe(
      "Infinite LoLdle - Multiplayer LoL guessing game with friends",
    );
    const description = head('meta[name="description"]')?.getAttribute(
      "content",
    );
    expect(description).toContain("League of Legends");
    expect(description?.length).toBeLessThanOrEqual(160);
    expect(head('link[rel="canonical"]')).toHaveAttribute(
      "href",
      "https://www.infiniteloldle.com/game/versus",
    );
    const data = document.querySelector('script[type="application/ld+json"]');
    expect(JSON.parse(data?.textContent ?? "null")).toMatchObject({
      "@type": "WebApplication",
      url: "https://www.infiniteloldle.com/game/versus",
    });
  });
});

describe("rooms", () => {
  it("starts a countdown at its full length", () => {
    vi.useFakeTimers({ now: 100_000 });
    const { fire } = inRoom();
    // The clock ticks every 200 ms, so it is behind when a snapshot lands.
    act(() => {
      vi.advanceTimersByTime(150);
    });

    fire(
      "room:state",
      roomView({
        phase: "in_round",
        serverNow: 500_000,
        round: round({ startsAt: 505_000, endsAt: 595_000 }),
      }),
    );

    expect(screen.getByRole("timer", { name: "Starts in" })).toHaveTextContent(
      "5",
    );
  });

  it("shows the hub without opening a connection", () => {
    setup();
    expect(createButton()).toBeEnabled();
    expect(io).not.toHaveBeenCalled();
  });

  it("connects on Create lobby, then shows the lobby and reports the room", async () => {
    const { fire, onRoomChange, user } = setup();
    expect(onRoomChange).toHaveBeenLastCalledWith(false);

    await user.click(createButton());
    expect(createButton()).toBeDisabled();
    fire("connect");
    expect(socket.of("room:create")).toHaveLength(1);

    fire("room:state", roomView());

    expect(screen.getByText("•••• ••••")).toBeInTheDocument();
    expect(onRoomChange).toHaveBeenLastCalledWith(true);
  });

  it("joins from an invite link and takes the code out of the address", async () => {
    const { fire } = setup("/game/versus/QX7K2M9P");
    fire("connect");
    expect(screen.getByText("Joining the room…")).toBeInTheDocument();

    await act(async () =>
      socket.reply("room:join", { ok: true, roomCode: "QX7K2M9P" }),
    );
    fire("room:state", roomView());

    expect(path()).toHaveTextContent(/^\/game\/versus$/);
  });

  it("shows why an invite link failed", async () => {
    const { fire } = setup("/game/versus/QX7K2M9P");
    fire("connect");

    await act(async () =>
      socket.reply("room:join", { ok: false, error: "ROOM_NOT_FOUND" }),
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Room not found.");
    expect(path()).toHaveTextContent(/^\/game\/versus$/);
  });

  it.each<[string, () => void, string]>([
    [
      "kicked",
      () => socket.fire("room:removed", { reason: "kicked" }),
      "You were removed from the room",
    ],
    [
      "replaced",
      () => socket.fire("session:replaced"),
      "Versus is open in another tab",
    ],
    [
      "unauthorized",
      () => socket.fire("connect_error", new Error("UNAUTHORIZED")),
      "Your player profile wasn't accepted",
    ],
  ])("has a screen for being %s", (_name, happen, heading) => {
    const { fire, onRoomChange } = inRoom();
    fire("room:state", roomView());

    act(happen);

    expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    expect(onRoomChange).toHaveBeenLastCalledWith(false);
  });

  it("has a screen for a room that is gone", async () => {
    sessionStorage.setItem("versusRoomCode", "QX7K2M9P");
    const { fire, user } = setup();
    fire("connect");
    await act(async () =>
      socket.reply("room:join", { ok: false, error: "ROOM_NOT_FOUND" }),
    );
    expect(
      screen.getByRole("heading", { name: "Room closed" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back to versus" }));

    expect(createButton()).toBeEnabled();
    expect(io).toHaveBeenCalledOnce();
  });

  it("lets a closed room's screen join another room", async () => {
    sessionStorage.setItem("versusRoomCode", "QX7K2M9P");
    const { fire, user } = setup();
    fire("connect");
    await act(async () =>
      socket.reply("room:join", { ok: false, error: "ROOM_NOT_FOUND" }),
    );

    await user.type(screen.getByLabelText(/room code/i), "nope");
    await user.click(screen.getByRole("button", { name: "Join" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "8 letters and numbers",
    );

    await user.clear(screen.getByLabelText(/room code/i));
    await user.type(screen.getByLabelText(/room code/i), "AB12CD34");
    await user.click(screen.getByRole("button", { name: "Join" }));
    fire("connect");
    expect(socket.of("room:join").pop()?.body).toEqual({ code: "AB12CD34" });
  });

  it("says when it can't connect", async () => {
    const { fire, user } = setup();
    await user.click(createButton());
    fire("connect_error", new Error("INTERNAL"));
    expect(
      screen.getByRole("heading", { name: "Can't connect" }),
    ).toBeInTheDocument();
  });

  it("covers the room while the connection is lost", () => {
    const { fire } = inRoom();
    fire("room:state", roomView());

    fire("disconnect", "transport close");

    expect(screen.getByText("Reconnecting…")).toBeInTheDocument();
    expect(screen.getByText("•••• ••••")).toBeInTheDocument();
  });
});

const inGame = () =>
  roomView({
    phase: "in_round",
    serverNow: 500_000,
    round: round({ startsAt: 400_000, endsAt: 590_000 }),
  });

const leaveBar = () => screen.getByRole("button", { name: "Leave" });

describe("leaving a game", () => {
  it("asks first, and lets the player stay", async () => {
    const { fire, user } = inRoom();
    fire("room:state", inGame());

    await user.click(leaveBar());
    const dialog = screen.getByRole("alertdialog", { name: "Leave the game?" });
    expect(dialog).toHaveTextContent("can't join it again");
    expect(socket.of("room:leave")).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Stay" }));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(socket.of("room:leave")).toHaveLength(0);
  });

  it("doesn't promise a way back from the final results", async () => {
    const { fire } = inRoom();
    fire("room:state", roomView({ phase: "game_end" }));
    await pressBack();
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "You can't come back until the host has taken the room back",
    );
  });

  it("asks before leaving from the final results", async () => {
    const { fire, user } = inRoom();
    fire("room:state", roomView({ phase: "game_end" }));
    await user.click(screen.getByRole("button", { name: "Leave" }));

    const dialog = screen.getByRole("alertdialog", { name: "Leave the room?" });
    expect(socket.of("room:leave")).toHaveLength(0);

    await user.click(within(dialog).getByRole("button", { name: "Stay" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(socket.of("room:leave")).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Leave" }));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Leave",
      }),
    );
    expect(socket.of("room:leave")).toHaveLength(1);
  });

  it("leaves once the player confirms", async () => {
    const { fire, user } = inRoom();
    fire("room:state", inGame());
    await user.click(leaveBar());

    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Leave",
      }),
    );
    await act(async () => socket.reply("room:leave", { ok: true }));

    expect(createButton()).toBeEnabled();
  });

  it("asks instead of leaving when Back is pressed", async () => {
    const { fire } = inRoom();
    fire("room:state", inGame());

    await pressBack();
    expect(
      screen.getByRole("alertdialog", { name: "Leave the game?" }),
    ).toBeInTheDocument();

    // Back again counts as staying.
    await pressBack();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(
      screen.getByRole("timer", { name: "Time left" }),
    ).toBeInTheDocument();
  });

  it("lets a player out of the reconnect screen", async () => {
    const { fire, user } = inRoom();
    fire("room:state", inGame());
    fire("disconnect", "transport close");

    await user.click(screen.getByRole("button", { name: "Leave the game" }));

    expect(createButton()).toBeEnabled();
    expect(sessionStorage.getItem("versusRoomCode")).toBeNull();
  });

  it("keeps the reconnect screen until the room has answered", async () => {
    const { fire } = inRoom();
    fire("room:state", inGame());
    fire("disconnect", "transport close");
    expect(screen.getByText("Reconnecting…")).toBeInTheDocument();

    fire("connect");
    expect(screen.getByText("Back online")).toBeInTheDocument();

    fire("room:state", { ...inGame(), version: 2 });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("giving up", () => {
  it("lets a player cancel a join that doesn't finish", async () => {
    const { fire, user } = setup("/game/versus/QX7K2M9P");
    fire("connect");
    expect(screen.getByText("Joining the room…")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(createButton()).toBeEnabled();
    expect(path()).toHaveTextContent(/^\/game\/versus$/);
    expect(sessionStorage.getItem("versusRoomCode")).toBeNull();
  });

  it("lets a player cancel when the server can't be reached", async () => {
    const { fire, user } = setup();
    await user.click(createButton());
    fire("connect_error", new Error("INTERNAL"));

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(createButton()).toBeEnabled();
  });
});

describe("for screen readers", () => {
  it("has a page heading for each screen", () => {
    const { fire } = inRoom();
    fire("room:state", roomView());
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Lobby",
    );

    fire("room:state", { ...inGame(), version: 2 });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      /Round 1 of 10/,
    );
  });

  it("says what changes in the room", () => {
    const { fire } = inRoom();
    fire("room:state", inGame());

    fire("room:state", {
      ...inGame(),
      version: 2,
      pause: {
        since: 500_000,
        resumesAt: 530_000,
        waitingFor: [{ playerId: 2, nickname: "Player 2", until: 530_000 }],
      },
    });

    expect(
      screen.getByText("Game paused. Player 2 lost connection."),
    ).toHaveAttribute("aria-live", "polite");
  });
});
