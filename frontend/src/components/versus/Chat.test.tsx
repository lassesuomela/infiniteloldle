import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VersusChatEntry, VersusRoomView } from "../../types/versus";
import Chat from "./Chat";
import { roomView, round } from "./testData";
import { fakeSend, stubMobile } from "./testSend";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const system = (
  id: number,
  event: Extract<VersusChatEntry, { kind: "system" }>["event"],
  nickname: string | null = null,
  roundNumber: number | null = null,
): VersusChatEntry => ({
  id,
  at: 0,
  kind: "system",
  event,
  nickname,
  round: roundNumber,
});

const message = (id: number, text: string): VersusChatEntry => ({
  id,
  at: 0,
  kind: "message",
  playerId: 2,
  nickname: "Mikko",
  text,
});

const inRound: Partial<VersusRoomView> = {
  phase: "in_round",
  round: round(),
  chat: [system(1, "round_started", null, 1), message(2, "so blurry")],
};

function setup(
  overrides: Partial<VersusRoomView> = {},
  variant: "lobby" | "game" = "lobby",
  reply?: Parameters<typeof fakeSend>[0],
) {
  const { send, calls } = fakeSend(reply);
  const view = roomView(overrides);
  const rendered = render(<Chat view={view} send={send} variant={variant} />);
  const update = (change: Partial<VersusRoomView>) =>
    rendered.rerender(
      <Chat view={{ ...view, ...change }} send={send} variant={variant} />,
    );
  return { user: userEvent.setup(), calls, update };
}

const toggle = () => screen.getByRole("button", { name: /^Chat/ });

describe("Chat", () => {
  it("writes out system lines and messages", () => {
    setup({
      chat: [
        system(1, "joined", "Aino"),
        system(2, "settings_changed"),
        system(3, "solved", "Aino", 3),
        system(4, "time_up", null, 4),
        system(5, "host_changed", "Aino"),
        message(6, "speed scoring pls"),
      ],
    });
    for (const line of [
      "Aino joined the room",
      "Host changed the settings",
      "Aino solved round 3",
      "Time ran out on round 4",
      "Aino is now the host",
      "speed scoring pls",
    ]) {
      expect(screen.getByText(line)).toBeInTheDocument();
    }
  });

  it("is folded during a round, counting what was missed", async () => {
    const { user, update } = setup(inRound, "game");
    expect(screen.queryByText("so blurry")).not.toBeInTheDocument();
    expect(toggle()).toHaveTextContent("2");

    await user.click(toggle());
    expect(screen.getByText("so blurry")).toBeInTheDocument();
    await user.click(toggle());
    expect(toggle()).not.toHaveTextContent(/\d/);

    update({ chat: [...(inRound.chat ?? []), message(3, "help")] });
    expect(toggle()).toHaveTextContent("1");
  });

  it("opens once the round is solved", () => {
    setup(
      {
        ...inRound,
        me: {
          id: 1,
          guesses: [],
          answer: { name: "Jinx", key: "Jinx", title: null },
          points: 1,
        },
      },
      "game",
    );
    expect(screen.getByText("so blurry")).toBeInTheDocument();
    expect(screen.getByText("You see all messages")).toBeInTheDocument();
  });

  it("is a closed sheet between rounds on a small screen", () => {
    stubMobile(true);
    setup({ ...inRound, phase: "round_end" }, "game");
    expect(screen.queryByText("so blurry")).not.toBeInTheDocument();
  });

  it.each([
    [["Mikko"], "Mikko is chatting. Solve to read along."],
    [["Mikko", "Ville"], "Mikko and Ville are chatting. Solve to read along."],
    [
      ["Mikko", "Ville", "Aino"],
      "Mikko, Ville and Aino are chatting. Solve to read along.",
    ],
  ])("notes hidden messages from %j", (hiddenChatters, notice) => {
    setup({ hiddenChatters });
    expect(screen.getByText(notice)).toBeInTheDocument();
  });

  it("sends a message and clears the field", async () => {
    const { user, calls } = setup();
    const input = screen.getByLabelText("Message");
    expect(input).toHaveAttribute("maxlength", "200");

    await user.type(input, "  hi all  {Enter}");

    expect(calls).toEqual([["chat:send", { text: "hi all" }]]);
    expect(input).toHaveValue("");
  });

  it("sends nothing for blank text", async () => {
    const { user, calls } = setup();
    await user.type(screen.getByLabelText("Message"), "   {Enter}");
    expect(calls).toEqual([]);
  });

  it("keeps the text when the server refuses it", async () => {
    const { user } = setup({}, "lobby", { ok: false, error: "RATE_LIMITED" });
    const input = screen.getByLabelText("Message");

    await user.type(input, "hi{Enter}");

    expect(input).toHaveValue("hi");
    expect(screen.getByRole("alert")).toHaveTextContent("Too many messages");
  });
});
