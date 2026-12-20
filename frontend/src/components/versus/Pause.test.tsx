import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { PauseOverlay, ReconnectOverlay } from "./Pause";
import { fakeSend } from "./testSend";

afterEach(cleanup);

const pause = {
  since: 0,
  resumesAt: 30_000,
  waitingFor: [{ playerId: 3, nickname: "Jere", until: 30_000 }],
};

function setup(isHost: boolean, waitingFor = pause.waitingFor) {
  const { send, calls } = fakeSend();
  render(
    <PauseOverlay
      pause={{ ...pause, waitingFor }}
      isHost={isHost}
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
    expect(screen.getByText("Jere lost connection.")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("24");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("names everyone who is missing", () => {
    setup(false, [
      ...pause.waitingFor,
      { playerId: 4, nickname: "Aino", until: 30_000 },
    ]);
    expect(
      screen.getByText("Jere and Aino lost connection."),
    ).toBeInTheDocument();
  });

  it("lets the host resume", async () => {
    const calls = setup(true);
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Resume now" }));
    expect(calls).toContainEqual(["game:resume", {}]);
  });
});

describe("ReconnectOverlay", () => {
  it("shows the held time and the attempt during a game", () => {
    render(
      <ReconnectOverlay
        disconnectedAt={1000}
        attempt={3}
        isPlaying
        now={7000}
      />,
    );
    expect(screen.getByText("Reconnecting…")).toBeInTheDocument();
    expect(screen.getByText(/your spot is held for 24 s/)).toBeInTheDocument();
    expect(screen.getByText("Attempt 3")).toBeInTheDocument();
  });

  it("doesn't speak of a pause in the lobby", () => {
    render(
      <ReconnectOverlay
        disconnectedAt={1000}
        attempt={0}
        isPlaying={false}
        now={100_000}
      />,
    );
    expect(screen.queryByText(/paused/)).toBeNull();
    expect(screen.queryByText(/Attempt/)).toBeNull();
  });
});
