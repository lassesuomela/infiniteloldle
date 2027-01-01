import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithStore } from "../../../games/testStore";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VersusRoomView } from "../../../../types/versus";
import Lobby from "./Lobby";
import { player, roomView } from "../../testing/testData";
import { fakeSend, stubMobile } from "../../testing/testSend";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "share");
});

const stubShare = (share: () => Promise<void>) => {
  Object.defineProperty(navigator, "share", {
    configurable: true,
    value: share,
  });
};

function setup(
  overrides: Partial<VersusRoomView> = {},
  reply?: Parameters<typeof fakeSend>[0],
) {
  const { send, calls } = fakeSend(reply);
  const onLeave = vi.fn();
  renderWithStore(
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

const host = player(1, "Player 1", { isHost: true });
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
      screen.getByText("Send this link to your friends."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Copy invite link" }),
    ).toBeNull();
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
    expect(within(list).getAllByRole("listitem")).toHaveLength(10);
    expect(within(list).getAllByText("Open slot")).toHaveLength(4);
    expect(within(list).queryByRole("button", { name: /Copy/ })).toBeNull();
    expect(within(list).getByText("Slot 7 locked")).toBeInTheDocument();
    expect(within(list).getByText("Slot 10 locked")).toBeInTheDocument();
    expect(screen.getByText("2/6")).toBeInTheDocument();
  });

  it("shows who is ready and who has dropped", () => {
    setup({
      players: [
        host,
        player(2, "Player 2", { ready: true }),
        player(3, "Player 3"),
        player(4, "Player 4", { status: "disconnected" }),
      ],
    });
    const card = (name: string) =>
      within(screen.getByText(name).closest("li") as HTMLElement);
    expect(card("Player 1").getByText("Host")).toBeInTheDocument();
    expect(card("Player 2").getByText("Ready")).toBeInTheDocument();
    expect(card("Player 3").getByText("Not ready")).toBeInTheDocument();
    expect(card("Player 4").getByText("Disconnected")).toBeInTheDocument();
  });

  it("lets the host kick, but not themselves", async () => {
    const { user, calls } = setup();
    expect(
      screen.queryByRole("button", { name: "Kick Player 1" }),
    ).not.toBeInTheDocument();
    await user.click(button("Kick Player 2"));
    // Asks first, since it can't be taken back.
    expect(calls).not.toContainEqual(["room:kick", { playerId: 2 }]);
    expect(
      screen.getByRole("alertdialog", { name: "Remove Player 2?" }),
    ).toBeInTheDocument();
    await user.click(button("Remove"));
    expect(calls).toContainEqual(["room:kick", { playerId: 2 }]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("leaves", async () => {
    const { user, onLeave } = setup();
    await user.click(button("Leave"));
    expect(onLeave).toHaveBeenCalledOnce();
  });
});

describe("starting", () => {
  it("needs two connected players", () => {
    setup({
      players: [host, player(2, "Player 2", { status: "disconnected" })],
    });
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
      screen.getByText("Waiting for Player 2 to ready up"),
    ).toBeInTheDocument();

    await user.click(button("Start anyway"));

    expect(calls).toContainEqual(["game:start", { force: true }]);
  });

  it("starts once everyone is ready", async () => {
    const { user, calls } = setup({
      players: [host, player(2, "Player 2", { ready: true })],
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
      { players: [host, player(2, "Player 2", { ready: true })] },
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

  it.each<[string, object]>([
    ["Monochrome", { monochrome: true }],
    ["Flipped", { flipped: true }],
    ["Simplify resource", { simpleResource: true }],
    ["Blocky", { blur: "blocky" }],
  ])("lets the host change the modifier %s", async (name, change) => {
    const { user, calls } = setup();
    await user.click(button(name));
    expect(calls).toContainEqual(["room:settings", { settings: change }]);
  });

  it("marks the modifiers and the blur style that are on", () => {
    setup({
      settings: {
        ...roomView().settings,
        flipped: true,
        blur: "blocky",
      },
    });
    expect(button("Flipped")).toHaveAttribute("aria-pressed", "true");
    expect(button("Monochrome")).toHaveAttribute("aria-pressed", "false");
    expect(button("Blocky")).toHaveAttribute("aria-pressed", "true");
    expect(button("Smooth")).toHaveAttribute("aria-pressed", "false");
  });

  it("explains a modifier on hover, and below only while it is on", async () => {
    const { user } = setup();
    expect(button("Flipped")).toHaveAttribute(
      "data-tooltip-content",
      "Pictures are upside down.",
    );
    expect(button("Blocky")).toHaveAttribute("data-tooltip-content");
    expect(
      screen.queryByText(/They apply to everyone/),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/pixels that sharpen/)).not.toBeInTheDocument();

    await user.hover(button("Flipped"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Pictures are upside down.",
    );
  });

  it("says below what the modifiers that are on do", () => {
    setup({
      settings: {
        ...roomView().settings,
        monochrome: true,
        flipped: true,
        blur: "blocky",
      },
    });
    expect(
      screen.getByText(
        "Pictures lose their colour. Pictures are upside down. They apply to everyone.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Blocky turns the picture into pixels that sharpen over time.",
      ),
    ).toBeInTheDocument();
  });

  it("only explains Off while the time limit is off", () => {
    setup();
    expect(
      screen.queryByText(/Off still ends a round/),
    ).not.toBeInTheDocument();
  });

  it("explains Off when the time limit is off", () => {
    setup({ settings: { ...roomView().settings, timeLimitSec: null } });
    expect(screen.getByText(/Off still ends a round/)).toBeInTheDocument();
  });

  it("turns a modifier off again", async () => {
    const { user, calls } = setup({
      settings: { ...roomView().settings, monochrome: true },
    });
    await user.click(button("Monochrome"));
    expect(calls).toContainEqual([
      "room:settings",
      { settings: { monochrome: false } },
    ]);
  });

  it("shows a guest which modifiers are on", () => {
    setup({
      ...guestView,
      settings: {
        ...roomView().settings,
        monochrome: true,
        simpleResource: true,
        blur: "blocky",
      },
    });
    for (const name of ["Monochrome", "Simplified resource", "Blocky blur"]) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
    expect(screen.getByText("Pictures lose their colour.")).toBeInTheDocument();
    expect(screen.queryByText("Flipped")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Monochrome" }),
    ).not.toBeInTheDocument();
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
    for (const mode of ["Champion", "Splash", "Ability", "Item"]) {
      expect(screen.getByText(mode)).toBeInTheDocument();
    }
  });

  it("opens as its own panel on a small screen", async () => {
    stubMobile(true);
    const { user } = setup();
    expect(
      screen.getByText("Max players").nextElementSibling,
    ).toHaveTextContent("6");
    expect(screen.getByText("Rounds").nextElementSibling).toHaveTextContent(
      "10",
    );
    expect(screen.getByText("Time limit").nextElementSibling).toHaveTextContent(
      "90 s",
    );
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();

    await user.click(button("Edit"));
    expect(screen.getByText("Room settings")).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(2);

    await user.click(button("Back to lobby"));
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });
});

describe("sharing the invite", () => {
  it("offers the phone's share sheet where there is one", async () => {
    const share = vi.fn(async () => {});
    stubShare(share);
    const { user } = setup();

    await user.click(button(/Share invite/));

    expect(share).toHaveBeenCalledWith({
      title: "Infinite LoLdle Versus",
      text: "Join my Infinite LoLdle Versus lobby",
      url: `${window.location.origin}/game/versus/QX7K2M9P`,
    });
  });

  it("says nothing when the share sheet is closed again", async () => {
    const share = vi.fn(async () => {
      throw new DOMException("closed", "AbortError");
    });
    stubShare(share);
    const { user } = setup();

    await user.click(button(/Share invite/));

    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("points to the copy buttons when sharing fails", async () => {
    const share = vi.fn(async () => {
      throw new DOMException("no", "NotAllowedError");
    });
    stubShare(share);
    const { user } = setup();

    await user.click(button(/Share invite/));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Copy the link instead",
    );
  });

  it("is left out where the browser can't share", () => {
    setup();
    expect(screen.queryByRole("button", { name: /Share invite/ })).toBeNull();
  });
});

describe("the ready button", () => {
  it("pulses until the guest is ready", () => {
    setup(guestView);
    expect(button("Ready up")).toHaveClass("vs-btn--pulse");
    expect(screen.getByText("Ready up so the host can start")).toBeVisible();
  });

  it("turns into a calm confirmation once ready, saying how to undo it", async () => {
    const { user, calls } = setup({
      ...guestView,
      players: [host, player(2, "Player 2", { ready: true })],
    });
    const ready = button(/You're ready/);
    expect(ready).not.toHaveClass("vs-btn--pulse");
    expect(ready).toHaveTextContent("Press to cancel");
    expect(screen.getByText("Waiting for the host to start")).toBeVisible();

    await user.click(ready);

    expect(calls).toContainEqual(["room:ready", { ready: false }]);
  });

  it("pulses the host's start button once everyone is ready", () => {
    setup({ players: [host, player(2, "Player 2", { ready: true })] });
    expect(button("Start game")).toHaveClass("vs-btn--pulse");
  });

  it("doesn't list every player who still has to ready up", () => {
    setup({ players: [host, player(2, "Player 2"), player(3, "Player 3")] });
    expect(button("Start game")).toHaveAccessibleDescription(
      "Waiting for everyone to be ready",
    );
    expect(screen.queryByText(/Player 2 to ready up/)).not.toBeInTheDocument();
  });

  it("explains a disabled start button", () => {
    setup();
    expect(button("Start game")).toHaveAccessibleDescription(
      "Waiting for Player 2 to ready up",
    );
  });
});

describe("the settings panel on a small screen", () => {
  it("is a dialog that closes on Escape and gives focus back", async () => {
    stubMobile(true);
    const { user } = setup();
    await user.click(button("Edit"));
    expect(screen.getByRole("dialog", { name: "Room settings" })).toHaveFocus();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button("Edit")).toHaveFocus();
  });

  it("shows a refused change inside the panel, not behind it", async () => {
    stubMobile(true);
    const { user } = setup({}, { ok: false, error: "TOO_MANY_PLAYERS" });
    await user.click(button("Edit"));

    await user.click(button("Fewer rounds"));

    expect(
      await within(screen.getByRole("dialog")).findByRole("alert"),
    ).toHaveTextContent("There are already more players than that.");
  });

  it("shows one round as the value of Rounds", () => {
    stubMobile(true);
    setup({ settings: { ...roomView().settings, rounds: 1 } });
    expect(screen.getByText("Rounds").nextElementSibling).toHaveTextContent(
      "1",
    );
  });
});
