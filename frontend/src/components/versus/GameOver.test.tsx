import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithStore } from "../games/testStore";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VersusRoomView } from "../../types/versus";
import GameOver from "./GameOver";
import { player, result, roomView, summary } from "./testData";
import { fakeSend, stubMobile } from "./testSend";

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
    result(1, "Lasse", solved(9000, 90, 90)),
    result(2, "Mikko", solved(20_000, 80, 80)),
    result(3, "Aino"),
  ]),
  summary(
    2,
    [
      result(2, "Mikko", solved(15_000, 130, 210)),
      result(1, "Lasse", { total: 90 }),
      result(3, "Aino"),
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
          player(2, "Mikko", { score: 210 }),
          player(1, "Lasse", { score: 90, isHost: true }),
          player(3, "Aino"),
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
  it("shows the winner and the player's own result", () => {
    setup();
    expect(screen.getByText("Game over · 2 rounds")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Mikko" })).toBeInTheDocument();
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
    expect(standings.getByText("Mikko").closest("tr")).toHaveTextContent(
      "1Mikko1210",
    );
    expect(standings.getByText("Lasse").closest("tr")).toHaveTextContent(
      "2Lasseyou190",
    );
    const rounds = table("Round by round");
    expect(rounds.getByText("Thresh").closest("tr")).toHaveTextContent(
      "2AbilityThresh1301st · 0:15––",
    );
  });

  it("lists round winners on a small screen", () => {
    stubMobile(true);
    setup();
    const winners = within(screen.getByRole("list", { name: "Round winners" }));
    expect(winners.getByText("Thresh").closest("li")).toHaveTextContent(
      "2ThreshAbilityMikko0:15",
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
      players: [player(1, "Lasse", { isHost: true }), player(2, "Mikko")],
    });
    expect(
      screen.getByRole("heading", { name: "No winner" }),
    ).toBeInTheDocument();
    expect(screen.getByText("No rounds were played.")).toBeInTheDocument();
  });

  it("doesn't call a clear win a tie", () => {
    setup();
    expect(screen.getByText("Winner")).toBeInTheDocument();
    expect(screen.queryByText(/Joint winners/)).toBeNull();
    expect(screen.queryByText(/points each/)).toBeNull();
  });

  it("leaves the winner out of a game nobody scored in", () => {
    setup({
      history: [],
      players: [player(1, "Lasse", { isHost: true }), player(2, "Mikko")],
    });
    expect(screen.queryByText(/Joint winners/)).toBeNull();
    expect(document.querySelector(".vs-podium")).toBeNull();
  });
});

describe("GameOver with a tie", () => {
  const tied = [
    player(2, "Mikko", { score: 210 }),
    player(1, "Lasse", { score: 210, isHost: true }),
    player(3, "Aino", { score: 40 }),
  ];

  it("names every player on the top score as a joint winner", () => {
    setup({ players: tied });
    expect(
      screen.getByRole("heading", { level: 1, name: "Tie" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Joint winners")).toBeInTheDocument();
    expect(screen.getByText("Mikko and Lasse")).toBeInTheDocument();
    expect(
      screen.getByText("210 points each · won 1 of 2 rounds"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Winner")).toBeNull();
  });

  it("lists three joint winners with commas", () => {
    setup({
      players: [
        player(2, "Mikko", { score: 100 }),
        player(1, "Lasse", { score: 100, isHost: true }),
        player(3, "Aino", { score: 100 }),
      ],
    });
    expect(screen.getByText("Mikko, Lasse and Aino")).toBeInTheDocument();
  });

  it("gives tied players the same place in the standings", () => {
    setup({ players: tied });
    const standings = table("Standings");
    expect(standings.getByText("Mikko").closest("tr")).toHaveTextContent(
      "1Mikko1210",
    );
    expect(standings.getByText("Lasse").closest("tr")).toHaveTextContent(
      "1Lasseyou1210",
    );
    expect(standings.getByText("Aino").closest("tr")).toHaveTextContent(
      "3Aino040",
    );
  });

  it("tells a tied leader they placed first together", () => {
    setup({ players: tied });
    expect(screen.getByText(/^You placed 1st \(tied\)\./)).toBeInTheDocument();
  });

  it("tells a player outside the tie their own place", () => {
    setup({
      players: tied,
      me: { id: 3, guesses: [], answer: null, points: null },
    });
    expect(screen.getByText(/^You placed 3rd\./)).toBeInTheDocument();
  });

  it("shares second place behind a clear winner", () => {
    setup({
      players: [
        player(2, "Mikko", { score: 300 }),
        player(1, "Lasse", { score: 90, isHost: true }),
        player(3, "Aino", { score: 90 }),
      ],
    });
    expect(screen.getByText("Winner")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Mikko" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/^You placed 2nd \(tied\)\./)).toBeInTheDocument();
    const places = table("Standings")
      .getAllByRole("row")
      .slice(1)
      .map((row) => row.querySelector("td")?.textContent);
    expect(places).toEqual(["1", "2", "2"]);
  });

  it("crowns every tied leader on the podium", () => {
    setup({ players: tied });
    const podium = document.querySelector(".vs-podium");
    expect(podium).not.toBeNull();
    const leaders = podium?.querySelectorAll(".vs-podium__1") ?? [];
    expect([...leaders].map((el) => el.textContent)).toEqual([
      expect.stringContaining("Lasse"),
      expect.stringContaining("Mikko"),
    ]);
    expect(podium?.querySelectorAll(".vs-icon")).toHaveLength(2);
    expect(podium?.querySelector(".vs-podium__3")).toHaveTextContent("Aino");
  });

  it("numbers the copied result by shared place", async () => {
    const prompt = vi.spyOn(window, "prompt").mockReturnValue(null);
    const { user } = setup({ players: tied });

    await user.click(screen.getByRole("button", { name: "Copy result" }));

    expect(prompt.mock.calls[0]?.[1]).toContain(
      ["1. Mikko 210", "1. Lasse 210", "3. Aino 40"].join("\n"),
    );
    prompt.mockRestore();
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
          players: [player(1, "Lasse", { isHost: true }), player(2, "Mikko")],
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
