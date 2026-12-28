import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithStore } from "../../games/testStore";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VersusRoomView } from "../../../types/versus";
import GameOver from "./GameOver";
import { player, result, roomView, summary } from "../testing/testData";
import { fakeSend, stubMobile } from "../testing/testSend";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const solved = (elapsedMs: number, points: number, total: number) => ({
  solved: true,
  elapsedMs,
  points,
  total,
});

const history = [
  summary(1, [
    result(1, "Player 1", solved(9000, 90, 90)),
    result(2, "Player 2", solved(20_000, 80, 80)),
    result(3, "Player 3"),
  ]),
  summary(
    2,
    [
      result(2, "Player 2", solved(15_000, 130, 210)),
      result(1, "Player 1", { total: 90 }),
      result(3, "Player 3"),
    ],
    { mode: "ability", answer: { name: "Thresh", key: "Thresh", title: null } },
  ),
];

function setup(overrides: Partial<VersusRoomView> = {}) {
  const { send, calls } = fakeSend();
  const onLeave = vi.fn();
  renderWithStore(
    <GameOver
      view={roomView({
        phase: "game_end",
        endReason: "completed",
        players: [
          player(2, "Player 2", { score: 210 }),
          player(1, "Player 1", { score: 90, isHost: true }),
          player(3, "Player 3"),
        ],
        finalStandings: [
          { playerId: 2, nickname: "Player 2", score: 210 },
          { playerId: 1, nickname: "Player 1", score: 90 },
          { playerId: 3, nickname: "Player 3", score: 0 },
        ],
        history,
        ...overrides,
      })}
      send={send}
      onLeave={onLeave}
    />,
  );
  return { user: userEvent.setup(), calls, onLeave };
}

const table = (name: string) => within(screen.getByRole("table", { name }));

describe("GameOver", () => {
  it("says one point in the singular", () => {
    setup({
      finalStandings: [{ playerId: 2, nickname: "Player 2", score: 1 }],
    });
    expect(screen.getByText("1 point · won 1 of 2 rounds")).toBeInTheDocument();
  });

  it("shows the winner and the player's own result", () => {
    setup();
    expect(screen.getByText("Game over · 2 rounds")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Player 2" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("210 points · won 1 of 2 rounds"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "You placed 2nd. Your best round: Round 1, Jinx, solved in 9 s.",
      ),
    ).toBeInTheDocument();
  });

  it("shows the standings and every round", () => {
    setup();
    const standings = table("Standings");
    expect(standings.getByText("Player 2").closest("tr")).toHaveTextContent(
      "1Player 21210",
    );
    expect(standings.getByText("Player 1").closest("tr")).toHaveTextContent(
      "2Player 1you190",
    );
    const rounds = table("Round by round");
    expect(rounds.getByText("Thresh").closest("tr")).toHaveTextContent(
      "2AbilityThresh1301st · 0:15––",
    );
  });

  it("keeps a player who has left in the results", () => {
    setup({
      players: [
        player(1, "Player 1", { score: 90, isHost: true }),
        player(3, "Player 3"),
      ],
    });
    expect(
      screen.getByRole("heading", { name: "Player 2" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/^You placed 2nd\./)).toBeInTheDocument();
    expect(table("Standings").getByText("Player 2")).toBeInTheDocument();
    expect(
      table("Round by round").getByRole("columnheader", { name: "Player 2" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Play again" }),
    ).toBeInTheDocument();
  });

  it("lists round winners on a small screen", () => {
    stubMobile(true);
    setup();
    const winners = within(screen.getByRole("list", { name: "Round winners" }));
    expect(winners.getByText("Thresh").closest("li")).toHaveTextContent(
      "2ThreshAbilityPlayer 20:15",
    );
    expect(screen.queryByRole("table", { name: "Round by round" })).toBeNull();
  });

  it.each([
    ["not_enough_players", "not enough players were left"],
    ["content_unavailable", "the next round couldn't be loaded"],
  ] as const)("says why a game ended early: %s", (endReason, text) => {
    setup({ endReason });
    expect(screen.getByText(new RegExp(text))).toBeInTheDocument();
  });

  it("copes with a game without rounds or points", () => {
    setup({
      history: [],
      players: [player(1, "Player 1", { isHost: true }), player(2, "Player 2")],
      finalStandings: [
        { playerId: 1, nickname: "Player 1", score: 0 },
        { playerId: 2, nickname: "Player 2", score: 0 },
      ],
    });
    expect(
      screen.getByRole("heading", { name: "No winner" }),
    ).toBeInTheDocument();
    expect(screen.getByText("No rounds were played.")).toBeInTheDocument();
  });

  it("lets the host play again and anyone leave or copy", async () => {
    const { user, calls, onLeave } = setup();
    expect(
      screen.getByRole("button", { name: "Copy result" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Play again" }));
    await user.click(screen.getByRole("button", { name: "Leave" }));

    expect(calls).toContainEqual(["game:lobby", {}]);
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it("says why a new game couldn't be started", async () => {
    const { send } = fakeSend({ ok: false, error: "NOT_HOST" });
    renderWithStore(
      <GameOver
        view={roomView({
          phase: "game_end",
          players: [
            player(1, "Player 1", { isHost: true }),
            player(2, "Player 2"),
          ],
        })}
        send={send}
        onLeave={vi.fn()}
      />,
    );

    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Play again" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Only the host can do that.",
    );
  });

  it("is a screen of its own for screen readers", () => {
    setup();
    expect(
      screen.getByRole("heading", { level: 1, name: "Game over" }),
    ).toHaveFocus();
  });

  it("makes a guest wait for the host", () => {
    setup({ me: { id: 2, guesses: [], answer: null, points: null } });
    expect(screen.queryByRole("button", { name: "Play again" })).toBeNull();
    expect(
      screen.getByText("The host can start another game."),
    ).toBeInTheDocument();
  });
});
