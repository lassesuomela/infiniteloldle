import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VersusFailure } from "../../../types/versus";
import Hub from "./Hub";

afterEach(cleanup);

function setup(
  props: {
    joinError?: VersusFailure;
    createError?: VersusFailure;
    isBusy?: boolean;
  } = {},
) {
  const onCreate = vi.fn();
  const onJoin = vi.fn();
  const hub = (isBusy: boolean) => (
    <Hub
      isBusy={isBusy}
      joinError={props.joinError ?? null}
      createError={props.createError ?? null}
      onCreate={onCreate}
      onJoin={onJoin}
    />
  );
  const { rerender } = render(hub(props.isBusy ?? false));
  const connect = () => rerender(hub(true));
  const input = () => screen.getByLabelText("Room code or invite link");
  return { user: userEvent.setup(), onCreate, onJoin, input, connect };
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

  it("ties the message to the field that caused it", async () => {
    const { user, input } = setup();
    await user.type(input(), "nope");
    await user.click(screen.getByRole("button", { name: "Join" }));
    expect(input()).toHaveAccessibleDescription(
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
    setup({ joinError: error });
    expect(screen.getByRole("alert")).toHaveTextContent(message);
  });

  it("keeps a failed create away from the join form", () => {
    const { input } = setup({
      createError: { ok: false, error: "RATE_LIMITED" },
    });
    const form = input().closest("form") as HTMLElement;
    expect(screen.getByRole("alert")).toHaveTextContent("Too many lobbies");
    expect(within(form).queryByRole("alert")).toBeNull();
    expect(input()).not.toHaveAttribute("aria-invalid");
  });

  it("shows what a code looks like", () => {
    const { input } = setup();
    expect(input()).toHaveAttribute("placeholder", "e.g. QX7K 2M9P");
  });

  it("walks through a game in three steps", () => {
    setup();
    const steps = within(screen.getByRole("list", { name: "How to play" }));
    expect(
      steps.getAllByRole("heading").map((heading) => heading.textContent),
    ).toEqual(["Invite friends", "Guess", "Score points"]);
  });

  it("describes every game mode", () => {
    setup();
    expect(
      screen.queryAllByRole("term").map((term) => term.textContent),
    ).toEqual(["Champion", "Splash art", "Ability", "Item", "Legacy item"]);
  });

  it("answers common questions", () => {
    setup();
    expect(
      screen.getByRole("heading", { name: "Frequently asked questions" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: "Is it free, and do I need an account?",
      }),
    ).toBeInTheDocument();
  });

  it.each([
    ["QX7K2M9PZZZ", "QX7K2M9P"],
    ["qx7k 2m9pzz", "qx7k 2m9p"],
  ])("keeps the typed code %j to eight characters", async (typed, kept) => {
    const { user, input } = setup();
    await user.type(input(), typed);
    expect(input()).toHaveValue(kept);
  });

  it("turns a pasted invite link into its code", async () => {
    const { user, input } = setup();
    await user.click(input());
    await user.paste("https://www.infiniteloldle.com/game/versus/QX7K2M9P");
    expect(input()).toHaveValue("QX7K 2M9P");
  });

  it("says it's connecting in the card that was used", async () => {
    const { user, input, connect } = setup();
    await user.type(input(), "QX7K2M9P");
    await user.click(screen.getByRole("button", { name: "Join" }));
    connect();

    const form = input().closest("form") as HTMLElement;
    expect(within(form).getByText("Connecting…")).toBeInTheDocument();
    expect(screen.getAllByText("Connecting…")).toHaveLength(1);
  });

  it("can't be pressed again while it is connecting", () => {
    setup({ isBusy: true });
    expect(screen.getByRole("button", { name: "Create lobby" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Join" })).toBeDisabled();
    expect(screen.getByText("Connecting…")).toBeInTheDocument();
  });
});
