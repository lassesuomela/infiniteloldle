import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VersusRoomView } from "../../types/versus";
import Lobby from "./Lobby";
import { player, roomView } from "./testData";
import { fakeSend, stubMobile } from "./testSend";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(
  overrides: Partial<VersusRoomView> = {},
  reply?: Parameters<typeof fakeSend>[0],
) {
  const { send, calls } = fakeSend(reply);
  const onLeave = vi.fn();
  render(
    <Lobby
      view={roomView(overrides)}
      send={send}
      onLeave={onLeave}
      chat={<div>chat goes here</div>}
    />,
  );
  return { user: userEvent.setup(), calls, onLeave };
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });

const host = player(1, "Lasse", { isHost: true });
const guestView = {
  me: { id: 2, guesses: [], answer: null, points: null },
};

describe("room code", () => {
  it("is hidden until asked for, and offers both copies", async () => {
    const { user } = setup();
    expect(screen.queryByText("QX7K 2M9P")).not.toBeInTheDocument();
    expect(screen.queryByText(/QX7K2M9P/)).not.toBeInTheDocument();
    expect(button("Copy code")).toBeInTheDocument();
    expect(button("Copy invite link")).toBeInTheDocument();

    await user.click(button("Show room code"));
    expect(screen.getByText("QX7K 2M9P")).toBeInTheDocument();

    await user.click(button("Hide room code"));
    expect(screen.queryByText("QX7K 2M9P")).not.toBeInTheDocument();
  });

  it("shows the invite link, masked like the code, while the host is alone", async () => {
    const { user } = setup({ players: [host] });
    expect(screen.getByText("Invite players to start")).toBeInTheDocument();
    expect(
      screen.getByText("Versus needs at least 2 players."),
    ).toBeInTheDocument();
    const link = screen.getByLabelText("Invite link");
    expect(link).toHaveValue(`${window.location.origin}/game/versus/••••••••`);

    await user.click(button("Show room code"));
    expect(link).toHaveValue(`${window.location.origin}/game/versus/QX7K2M9P`);
  });
});

describe("players", () => {
  it("lists players, open slots and locked slots", () => {
    setup();
    const list = screen.getByRole("list", { name: "Players" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(8);
    expect(within(list).getAllByText("Open slot")).toHaveLength(4);
    expect(within(list).queryByRole("button", { name: /Copy/ })).toBeNull();
    expect(within(list).getByText("Slot 7 locked")).toBeInTheDocument();
    expect(within(list).getByText("Slot 8 locked")).toBeInTheDocument();
    expect(screen.getByText("2/6")).toBeInTheDocument();
  });

  it("shows who is ready and who has dropped", () => {
    setup({
      players: [
        host,
        player(2, "Mikko", { ready: true }),
        player(3, "Jere"),
        player(4, "Aino", { status: "disconnected" }),
      ],
    });
    const card = (name: string) =>
      within(screen.getByText(name).closest("li") as HTMLElement);
    expect(card("Lasse").getByText("Host")).toBeInTheDocument();
    expect(card("Mikko").getByText("Ready")).toBeInTheDocument();
    expect(card("Jere").getByText("Not ready")).toBeInTheDocument();
    expect(card("Aino").getByText("Disconnected")).toBeInTheDocument();
  });

  it("lets the host kick, but not themselves", async () => {
    const { user, calls } = setup();
    expect(
      screen.queryByRole("button", { name: "Kick Lasse" }),
    ).not.toBeInTheDocument();
    await user.click(button("Kick Mikko"));
    expect(calls).toContainEqual(["room:kick", { playerId: 2 }]);
  });

  it("leaves", async () => {
    const { user, onLeave } = setup();
    await user.click(button("Leave"));
    expect(onLeave).toHaveBeenCalledOnce();
  });
});

describe("starting", () => {
  it("needs two connected players", () => {
    setup({ players: [host, player(2, "Mikko", { status: "disconnected" })] });
    expect(button("Start game")).toBeDisabled();
    expect(screen.getByText("Needs at least 2 players")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Start anyway" }),
    ).not.toBeInTheDocument();
  });

  it("waits for ready players, or starts anyway", async () => {
    const { user, calls } = setup();
    expect(button("Start game")).toBeDisabled();
    expect(
      screen.getByText("Waiting for Mikko to ready up"),
    ).toBeInTheDocument();

    await user.click(button("Start anyway"));

    expect(calls).toContainEqual(["game:start", { force: true }]);
  });

  it("starts once everyone is ready", async () => {
    const { user, calls } = setup({
      players: [host, player(2, "Mikko", { ready: true })],
    });
    await user.click(button("Start game"));
    expect(calls).toContainEqual(["game:start", {}]);
  });

  it("gives a guest a ready toggle instead", async () => {
    const { user, calls } = setup(guestView);
    expect(
      screen.queryByRole("button", { name: "Start game" }),
    ).not.toBeInTheDocument();

    await user.click(button("Ready up"));

    expect(calls).toContainEqual(["room:ready", { ready: true }]);
  });

  it("shows why an action was refused", async () => {
    const { user } = setup(
      { players: [host, player(2, "Mikko", { ready: true })] },
      { ok: false, error: "NOT_ENOUGH_PLAYERS" },
    );
    await user.click(button("Start game"));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Needs at least 2 players.",
    );
  });
});

describe("settings", () => {
  it.each<[string, object]>([
    ["More rounds", { rounds: 10 }],
    ["Fewer rounds", { rounds: 9 }],
    ["More max players", { maxPlayers: 7 }],
    [
      "Legacy item",
      { modes: ["champion", "splash", "ability", "item", "oldItem"] },
    ],
    ["Splash", { modes: ["champion", "ability", "item"] }],
    ["30 s", { timeLimitSec: 30 }],
    ["60 s", { timeLimitSec: 60 }],
    ["180 s", { timeLimitSec: 180 }],
  ])("lets the host change them with %s", async (name, change) => {
    const { user, calls } = setup({
      settings: {
        ...roomView().settings,
        rounds: name === "More rounds" ? 9 : 10,
      },
    });
    await user.click(button(name));
    expect(calls).toContainEqual(["room:settings", { settings: change }]);
  });

  it("marks a chosen mode by its style, without a checkmark", () => {
    setup();
    expect(button("Champion")).toHaveAttribute("aria-pressed", "true");
    expect(button("Champion").textContent?.trim()).toBe("Champion");
  });

  it("changes the scoring", async () => {
    const { user, calls } = setup();
    await user.click(screen.getByRole("radio", { name: /First correct wins/ }));
    expect(calls).toContainEqual([
      "room:settings",
      { settings: { scoring: "first" } },
    ]);
  });

  it("stays within the limits", () => {
    setup({
      settings: {
        ...roomView().settings,
        maxPlayers: 2,
        rounds: 1,
        modes: ["item"],
      },
    });
    expect(button("Fewer max players")).toBeDisabled();
    expect(button("Fewer rounds")).toBeDisabled();
    expect(button("Item")).toBeDisabled();
    // Speed scoring needs a time limit.
    expect(button("Off")).toBeDisabled();
  });

  it("needs a time limit for speed scoring", () => {
    setup({
      settings: {
        ...roomView().settings,
        scoring: "first",
        timeLimitSec: null,
      },
    });
    expect(screen.getByRole("radio", { name: /Speed scoring/ })).toBeDisabled();
  });

  it("is read only for a guest", () => {
    setup(guestView);
    expect(
      screen.queryByRole("button", { name: "More rounds" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(
      screen.getByText("Champion, Splash, Ability, Item"),
    ).toBeInTheDocument();
  });

  it("opens as its own panel on a small screen", async () => {
    stubMobile(true);
    const { user } = setup();
    expect(
      screen.getByText("6 players · 10 rounds · 90 s"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();

    await user.click(button("Edit"));
    expect(screen.getByText("Room settings")).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(2);

    await user.click(button("Back to lobby"));
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });
});
