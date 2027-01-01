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
      chat={<p>The chat</p>}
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
    expect(screen.getByText("You placed 2nd")).toBeInTheDocument();
    expect(
      screen.getByText("Your best round: Round 1, Jinx, solved in 0:09"),
    ).toBeInTheDocument();
  });

  it("shows the standings and every round", async () => {
    const { user } = setup();
    const standings = table("Standings");
    expect(standings.getByText("Player 2").closest("tr")).toHaveTextContent(
      "1Player 21210",
    );
    expect(standings.getByText("Player 1").closest("tr")).toHaveTextContent(
      "2Player 1you190",
    );
    expect(screen.queryByRole("table", { name: "Round by round" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Round by round" }));
    const rounds = table("Round by round");
    expect(rounds.getByText("Thresh").closest("tr")).toHaveTextContent(
      "2AbilityThresh1301st · 0:15––",
    );
  });

  it("keeps a player who has left in the results", async () => {
    const { user } = setup({
      players: [
        player(1, "Player 1", { score: 90, isHost: true }),
        player(3, "Player 3"),
      ],
    });
    expect(
      screen.getByRole("heading", { name: "Player 2" }),
    ).toBeInTheDocument();
    expect(screen.getByText("You placed 2nd")).toBeInTheDocument();
    expect(table("Standings").getByText("Player 2")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Round by round" }));
    expect(
      table("Round by round").getByRole("columnheader", { name: "Player 2" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Back to lobby" }),
    ).toBeInTheDocument();
  });

  it("lists round winners on a small screen", async () => {
    stubMobile(true);
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Round winners" }));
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
    expect(screen.queryByText(/^You placed/)).toBeNull();
    expect(
      table("Standings").getByText("Player 1").closest("tr"),
    ).toHaveTextContent("–Player 1you00");
  });

  it("has the chat", () => {
    setup();
    expect(screen.getByText("The chat")).toBeInTheDocument();
  });

  it("lets the host go back to the lobby and anyone leave or copy", async () => {
    const { user, calls, onLeave } = setup();
    expect(
      screen.getByRole("button", { name: "Copy result" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back to lobby" }));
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
        chat={null}
      />,
    );

    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Back to lobby" }));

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
    expect(screen.queryByRole("button", { name: "Back to lobby" })).toBeNull();
    expect(
      screen
        .getByText("Waiting for the host to go back to the lobby.")
        .closest("header"),
    ).not.toBeNull();
  });

  it("puts the wait under the winner on a small screen", () => {
    stubMobile(true);
    setup({ me: { id: 2, guesses: [], answer: null, points: null } });
    expect(
      screen
        .getByText("Waiting for the host to go back to the lobby.")
        .closest("header"),
    ).toBeNull();
  });

  it("says the time ran out in a round nobody solved", async () => {
    const unsolved = summary(
      3,
      [result(1, "Player 1"), result(2, "Player 2")],
      { answer: { name: "Orianna", key: "Orianna", title: null } },
    );
    const { user } = setup({ history: [...history, unsolved] });
    await user.click(screen.getByRole("button", { name: "Round by round" }));
    expect(
      table("Round by round").getByText("Orianna").closest("tr"),
    ).toHaveTextContent("Time ran out");
    expect(
      table("Round by round").getByText("Thresh").closest("tr"),
    ).not.toHaveTextContent("Time ran out");
  });

  it("says the time ran out in the round winners too", async () => {
    stubMobile(true);
    const unsolved = summary(
      3,
      [result(1, "Player 1"), result(2, "Player 2")],
      { answer: { name: "Orianna", key: "Orianna", title: null } },
    );
    const { user } = setup({ history: [...history, unsolved] });
    await user.click(screen.getByRole("button", { name: "Round winners" }));
    expect(
      within(screen.getByRole("list", { name: "Round winners" }))
        .getByText("Orianna")
        .closest("li"),
    ).toHaveTextContent("NobodyTime ran out");
  });
});

describe("GameOver with a tie", () => {
  const standings = (...scores: [id: number, score: number][]) =>
    scores.map(([playerId, score]) => ({
      playerId,
      nickname: `Player ${playerId}`,
      score,
    }));
  const tied = standings([2, 210], [1, 210], [3, 40]);
  const places = () =>
    table("Standings")
      .getAllByRole("row")
      .slice(1)
      .map((row) => row.querySelector("td")?.textContent);

  it("doesn't call a clear win a tie", () => {
    setup();
    expect(screen.getByText("Winner")).toBeInTheDocument();
    expect(screen.queryByText("Tie")).toBeNull();
  });

  it("names every player on the top score in a tie", () => {
    setup({ finalStandings: tied });
    expect(screen.getByRole("heading", { name: "Tie" })).toBeInTheDocument();
    expect(screen.getByText("Player 2 and Player 1")).toBeInTheDocument();
    expect(screen.getByText("210 points each")).toBeInTheDocument();
    expect(screen.queryByText("Winner")).toBeNull();
  });

  it("lists three tied winners with commas", () => {
    setup({ finalStandings: standings([2, 1], [1, 1], [3, 1]) });
    expect(
      screen.getByText("Player 2, Player 1 and Player 3"),
    ).toBeInTheDocument();
    expect(screen.getByText("1 point each")).toBeInTheDocument();
  });

  it("shares first place and skips the next one", () => {
    setup({ finalStandings: tied });
    expect(places()).toEqual(["1", "1", "3"]);
    expect(screen.getByText("You placed 1st (tied)")).toBeInTheDocument();
  });

  it("tells a player outside the tie their own place", () => {
    setup({
      finalStandings: tied,
      me: { id: 3, guesses: [], answer: null, points: null },
    });
    expect(screen.getByText("You placed 3rd")).toBeInTheDocument();
  });

  it("shares second place behind a clear winner", () => {
    setup({ finalStandings: standings([2, 300], [1, 90], [3, 90]) });
    expect(
      screen.getByRole("heading", { name: "Player 2" }),
    ).toBeInTheDocument();
    expect(places()).toEqual(["1", "2", "2"]);
    expect(screen.getByText("You placed 2nd (tied)")).toBeInTheDocument();
  });

  it("crowns every tied leader on the podium", () => {
    setup({ finalStandings: tied });
    const podium = document.querySelector(".vs-podium");
    expect(podium?.querySelectorAll(".vs-podium__1 .vs-icon")).toHaveLength(2);
    expect(podium?.querySelector(".vs-podium__3")).toHaveTextContent(
      "Player 3",
    );
  });

  it("has no podium when it can't hold every tied winner", () => {
    setup({ finalStandings: standings([1, 50], [2, 50], [3, 50], [4, 50]) });
    expect(document.querySelector(".vs-podium")).toBeNull();
  });

  it("numbers the copied result by shared place", async () => {
    const { user } = setup({ finalStandings: tied });
    const prompt = vi.spyOn(window, "prompt").mockReturnValue(null);
    await user.click(screen.getByRole("button", { name: "Copy result" }));
    expect(prompt.mock.calls[0]?.[1]).toContain(
      "1. Player 2 210\n1. Player 1 210\n3. Player 3 40",
    );
    prompt.mockRestore();
  });
});
