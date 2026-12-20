import { act, cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { io } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithStore } from "../components/games/testStore";
import { FakeSocket } from "../components/versus/fakeSocket";
import { roomView } from "../components/versus/testData";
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

afterEach(() => {
  cleanup();
  vi.mocked(io).mockReset();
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

const path = () => screen.getByRole("status", { name: "path" });

describe("without a player profile", () => {
  it("says one is needed and doesn't connect", () => {
    localStorage.removeItem("token");
    localStorage.setItem("userDeleted", "true");
    setup();
    expect(
      screen.getByText("You need a player profile to play versus."),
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

describe("rooms", () => {
  it("shows the hub, then the lobby, and reports being in a room", () => {
    const { fire, onRoomChange } = setup();
    fire("connect");
    expect(screen.getByRole("button", { name: "Create lobby" })).toBeEnabled();
    expect(onRoomChange).toHaveBeenLastCalledWith(false);

    fire("room:state", roomView());

    expect(screen.getByText("QX7K 2M9P")).toBeInTheDocument();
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
    const { fire, onRoomChange } = setup();
    fire("connect");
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
    fire("connect");

    expect(
      screen.getByRole("button", { name: "Create lobby" }),
    ).toBeInTheDocument();
  });

  it("says when it can't connect", () => {
    const { fire } = setup();
    fire("connect_error", new Error("INTERNAL"));
    expect(
      screen.getByRole("heading", { name: "Can't connect" }),
    ).toBeInTheDocument();
  });

  it("covers the room while the connection is lost", () => {
    const { fire } = setup();
    fire("connect");
    fire("room:state", roomView());

    fire("disconnect", "transport close");

    expect(screen.getByText("Reconnecting…")).toBeInTheDocument();
    expect(screen.getByText("QX7K 2M9P")).toBeInTheDocument();
  });
});
