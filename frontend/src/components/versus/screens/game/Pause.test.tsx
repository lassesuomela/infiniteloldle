import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PauseOverlay, ReconnectOverlay } from "./Pause";
import { fakeSend } from "../../testing/testSend";

afterEach(cleanup);

const pause = {
  since: 0,
  resumesAt: 30_000,
  waitingFor: [{ playerId: 3, nickname: "Player 3", until: 30_000 }],
};

function setup(
  isHost: boolean,
  waitingFor = pause.waitingFor,
  endsGame = false,
) {
  const { send, calls } = fakeSend();
  render(
    <PauseOverlay
      pause={{ ...pause, waitingFor }}
      isHost={isHost}
      endsGame={endsGame}
      now={6000}
      send={send}
    />,
  );
  return calls;
}

describe("PauseOverlay", () => {
  it("says who is missing and how long the game waits", () => {
    setup(false);
    expect(screen.getByText("Game paused")).toBeInTheDocument();
    expect(screen.getByText("Player 3 lost connection.")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("24");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("names everyone who is missing", () => {
    setup(false, [
      ...pause.waitingFor,
      { playerId: 4, nickname: "Player 4", until: 30_000 },
    ]);
    expect(
      screen.getByText("Player 3 and Player 4 lost connection."),
    ).toBeInTheDocument();
  });

  it("has no countdown or button when only the server is being waited for", () => {
    setup(true, []);
    expect(
      screen.getByText("Getting the game ready again."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("timer")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("lets the host resume", async () => {
    const calls = setup(true);
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Resume now" }));
    expect(calls).toContainEqual(["game:resume", {}]);
  });

  it("says that going on alone ends the game", async () => {
    const calls = setup(true, pause.waitingFor, true);
    expect(screen.getByText(/It ends if you're the only one/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Resume now" })).toBeNull();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "End the game" }));
    expect(calls).toContainEqual(["game:resume", {}]);
  });
});

describe("PauseOverlay, when resuming fails", () => {
  it("says why", async () => {
    const { send } = fakeSend({ ok: false, error: "RATE_LIMITED" });
    render(
      <PauseOverlay
        pause={pause}
        isHost
        endsGame={false}
        now={6000}
        send={send}
      />,
    );
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Resume now" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Slow down a little.",
    );
  });

  it("is a dialog", () => {
    setup(true);
    expect(screen.getByRole("dialog", { name: "Game paused" })).toHaveAttribute(
      "aria-modal",
      "true",
    );
  });
});

describe("ReconnectOverlay", () => {
  const overlay = (
    props: Partial<Parameters<typeof ReconnectOverlay>[0]> = {},
  ) => {
    const onLeave = vi.fn();
    render(
      <ReconnectOverlay
        disconnectedAt={1000}
        attempt={0}
        stage="playing"
        isRejoining={false}
        now={7000}
        onLeave={onLeave}
        {...props}
      />,
    );
    return onLeave;
  };

  it("is a dialog that says what is happening", () => {
    overlay({ attempt: 3 });
    const dialog = screen.getByRole("alertdialog", { name: "Reconnecting…" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription(/up to 24 s/);
    expect(screen.getByText("Attempt 3")).toBeInTheDocument();
  });

  it("doesn't promise a pause once the game's hold has run out", () => {
    overlay({ now: 100_000 });
    expect(screen.queryByText(/pause for everyone/)).toBeNull();
    expect(
      screen.getByText(
        /goes on without you, or ends if only one player is left/,
      ),
    ).toBeInTheDocument();
  });

  it("counts the lobby's longer hold", () => {
    overlay({ stage: "lobby", now: 61_000 });
    expect(screen.getByText(/held for 4:00/)).toBeInTheDocument();
    expect(screen.queryByText(/paused/)).toBeNull();
  });

  it("says when the connection is back but the room isn't", () => {
    overlay({ isRejoining: true, attempt: 4 });
    expect(
      screen.getByRole("alertdialog", { name: "Back online" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Getting you back into the room/)).toBeVisible();
    expect(screen.queryByText(/Attempt/)).toBeNull();
  });

  it.each([
    ["lobby", "Leave the lobby"],
    ["playing", "Leave the game"],
    ["over", "Leave the game"],
  ] as const)("lets a player in the %s leave", async (stage, name) => {
    const onLeave = overlay({ stage });
    await userEvent.setup().click(screen.getByRole("button", { name }));
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it("keeps Tab inside and ignores Escape", async () => {
    overlay();
    const user = userEvent.setup();
    await user.tab();
    expect(
      screen.getByRole("button", { name: "Leave the game" }),
    ).toHaveFocus();
    await user.tab();
    expect(
      screen.getByRole("button", { name: "Leave the game" }),
    ).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});
