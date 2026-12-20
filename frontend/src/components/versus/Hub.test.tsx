import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VersusFailure } from "../../types/versus";
import Hub from "./Hub";

afterEach(cleanup);

function setup(props: { error?: VersusFailure; isConnected?: boolean } = {}) {
  const onCreate = vi.fn();
  const onJoin = vi.fn();
  render(
    <Hub
      isConnected={props.isConnected ?? true}
      error={props.error ?? null}
      onCreate={onCreate}
      onJoin={onJoin}
    />,
  );
  const input = () => screen.getByLabelText("Room code or invite link");
  return { user: userEvent.setup(), onCreate, onJoin, input };
}

describe("Hub", () => {
  it("creates a lobby", async () => {
    const { user, onCreate } = setup();
    await user.click(screen.getByRole("button", { name: "Create lobby" }));
    expect(onCreate).toHaveBeenCalledOnce();
  });

  it.each(["qx7k 2m9p", "https://www.infiniteloldle.com/game/versus/QX7K2M9P"])(
    "joins with %j",
    async (typed) => {
      const { user, onJoin, input } = setup();
      await user.type(input(), typed);
      await user.click(screen.getByRole("button", { name: "Join" }));
      expect(onJoin).toHaveBeenCalledWith("QX7K2M9P");
    },
  );

  it("says when the input isn't a code", async () => {
    const { user, onJoin, input } = setup();
    await user.type(input(), "nope");
    await user.click(screen.getByRole("button", { name: "Join" }));
    expect(onJoin).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "A room code has 8 letters and numbers.",
    );
  });

  it.each<[VersusFailure, string]>([
    [
      { ok: false, error: "ROOM_NOT_FOUND" },
      "Room not found. Check the code, or ask the host for a new link.",
    ],
    [
      { ok: false, error: "ROOM_FULL", players: 6, maxPlayers: 6 },
      "This room is full (6/6).",
    ],
    [{ ok: false, error: "GAME_IN_PROGRESS" }, "already started"],
    [{ ok: false, error: "SERVER_FULL" }, "no room for another lobby"],
    [{ ok: false, error: "RATE_LIMITED" }, "Too many attempts"],
  ])("shows its own message for $error", (error, message) => {
    setup({ error });
    expect(screen.getByRole("alert")).toHaveTextContent(message);
  });

  it("can't create or join before it is connected", () => {
    setup({ isConnected: false });
    expect(screen.getByRole("button", { name: "Create lobby" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Join" })).toBeDisabled();
  });
});
