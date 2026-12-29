import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  VersusSend,
  VersusChatEntry,
  VersusRoomView,
  VersusSettingChange,
} from "../../../types/versus";
import { createTestStore } from "../../games/testStore";
import Chat from "./Chat";
import { player, roomView, round } from "../testing/testData";
import { fakeSend, stubMobile } from "../testing/testSend";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const system = (
  id: number,
  event: Extract<VersusChatEntry, { kind: "system" }>["event"],
  nickname: string | null = null,
  roundNumber: number | null = null,
): Extract<VersusChatEntry, { kind: "system" }> => ({
  id,
  at: 0,
  kind: "system",
  event,
  nickname,
  round: roundNumber,
});

const settingChange = (
  id: number,
  change: VersusSettingChange,
): VersusChatEntry => ({
  ...system(id, "settings_changed"),
  change,
});

const message = (id: number, text: string): VersusChatEntry => ({
  id,
  at: 0,
  kind: "message",
  playerId: 2,
  nickname: "Player 2",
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
  const store = createTestStore();
  const chat = (change: Partial<VersusRoomView> = {}) => (
    <Provider store={store}>
      <Chat view={{ ...view, ...change }} send={send} variant={variant} />
    </Provider>
  );
  let rendered = render(chat());
  const update = (change: Partial<VersusRoomView>) =>
    rendered.rerender(chat(change));
  // What leaving the lobby for a game and coming back does.
  const rebuild = () => {
    rendered.unmount();
    rendered = render(chat());
  };
  return { user: userEvent.setup(), calls, update, rebuild };
}

const toggle = () => screen.getByRole("button", { name: /^Chat/ });

describe("Chat", () => {
  it("gives every player in a full room their own nickname colour", () => {
    // Ids far apart would share a colour if it came from the id alone.
    const ids = Array.from({ length: 10 }, (_, seat) => 1 + seat * 10);
    setup({
      players: ids.map((id) => player(id, `Player ${id}`)),
      chat: ids.map((id) => ({
        id,
        at: 0,
        kind: "message" as const,
        playerId: id,
        nickname: `Player ${id}`,
        text: "hi",
      })),
    });
    const colours = ids.map((id) => screen.getByText(`Player ${id}`).className);
    expect(new Set(colours).size).toBe(10);
  });

  it("is open on the final results", () => {
    setup({ phase: "game_end", chat: [message(1, "gg")] }, "game");
    expect(screen.getByText("gg")).toBeInTheDocument();
  });

  it("writes out system lines and messages", () => {
    setup({
      chat: [
        system(1, "joined", "Player 3"),
        system(2, "settings_changed"),
        system(3, "solved", "Player 3", 3),
        system(4, "time_up", null, 4),
        system(5, "host_changed", "Player 3"),
        message(6, "speed scoring pls"),
      ],
    });
    for (const line of [
      "Player 3 joined the room",
      "Host changed the settings",
      "Player 3 solved round 3",
      "Time ran out on round 4",
      "Player 3 is now the host",
      "speed scoring pls",
    ]) {
      expect(screen.getByText(line)).toBeInTheDocument();
    }
  });

  it.each<[VersusSettingChange, string]>([
    [
      { setting: "rounds", before: 10, after: 3 },
      "Host changed rounds from 10 to 3",
    ],
    [
      { setting: "maxPlayers", before: 8, after: 6 },
      "Host changed max players from 8 to 6",
    ],
    [
      { setting: "timeLimitSec", before: 90, after: null },
      "Host changed the time limit from 90 s to Off",
    ],
    [
      { setting: "scoring", before: "speed", after: "first" },
      "Host changed scoring from Speed scoring to First correct wins",
    ],
    [
      { setting: "monochrome", before: false, after: true },
      "Host turned monochrome on",
    ],
    [
      { setting: "flipped", before: true, after: false },
      "Host turned flipped off",
    ],
    [
      { setting: "simpleResource", before: false, after: true },
      "Host turned simplified resource on",
    ],
    [
      { setting: "blur", before: "smooth", after: "blocky" },
      "Host changed the blur style from Smooth to Blocky",
    ],
    [
      { setting: "modes", before: ["splash"], after: ["splash", "oldItem"] },
      "Host added Legacy item",
    ],
    [
      { setting: "modes", before: ["champion", "splash"], after: ["item"] },
      "Host added Item and removed Champion and Splash",
    ],
  ])("says what a settings change did: %j", (change, line) => {
    setup({ chat: [settingChange(1, change)] });
    expect(screen.getByText(line)).toBeInTheDocument();
  });

  it.each(["preparing_round", "in_round"] as const)(
    "is not shown while the phase is %s",
    (phase) => {
      setup({ ...inRound, phase }, "game");
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
      expect(screen.queryByText("so blurry")).not.toBeInTheDocument();
    },
  );

  it("stays hidden for a player who has solved the round", () => {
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
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("opens beside the result on a wide screen, keeping the draft", async () => {
    const { user, update } = setup({ ...inRound, phase: "round_end" }, "game");
    expect(screen.getByText("so blurry")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Message"), "gg");

    update({ phase: "in_round" });
    update({ phase: "round_end" });

    expect(screen.getByLabelText("Message")).toHaveValue("gg");
  });

  it("is a closed sheet between rounds on a small screen", async () => {
    stubMobile(true);
    const { user, update } = setup({ ...inRound, phase: "round_end" }, "game");
    expect(screen.queryByText("so blurry")).not.toBeInTheDocument();
    expect(toggle()).toHaveTextContent("2");

    await user.click(toggle());
    expect(screen.getByText("so blurry")).toBeInTheDocument();

    update({ phase: "in_round" });
    update({ phase: "round_end" });

    expect(screen.queryByText("so blurry")).not.toBeInTheDocument();
    expect(toggle()).not.toHaveTextContent(/\d/);
  });

  it("can be hidden in the lobby, counting what arrives meanwhile", async () => {
    const chat = [message(1, "hi all")];
    const { user, update } = setup({ chat });
    expect(screen.getByText("hi all")).toBeInTheDocument();

    await user.click(toggle());
    expect(screen.queryByText("hi all")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Message")).not.toBeInTheDocument();
    expect(toggle()).toHaveTextContent("Show");

    update({ chat: [...chat, message(2, "ready?")] });
    expect(toggle()).toHaveTextContent("1");

    await user.click(toggle());
    expect(screen.getByText("ready?")).toBeInTheDocument();
    expect(toggle()).toHaveTextContent("Hide");
  });

  it("stays hidden when the lobby is shown again", async () => {
    const { user, rebuild } = setup({ chat: [message(1, "hi all")] });
    await user.click(toggle());

    rebuild();

    expect(screen.queryByText("hi all")).not.toBeInTheDocument();
    expect(toggle()).toHaveTextContent("Show");
    expect(toggle()).not.toHaveTextContent(/\d/);
    expect(localStorage.getItem("isChatHidden")).toBe("true");
  });

  it("stays hidden at the end of the next round", async () => {
    const { user, update } = setup({ ...inRound, phase: "round_end" }, "game");
    await user.click(toggle());

    update({ phase: "in_round" });
    update({ phase: "round_end" });

    expect(screen.queryByText("so blurry")).not.toBeInTheDocument();
  });

  it("stays open again once it has been shown", async () => {
    const { user, rebuild } = setup({ chat: [message(1, "hi all")] });
    await user.click(toggle());
    await user.click(toggle());

    rebuild();

    expect(screen.getByText("hi all")).toBeInTheDocument();
    expect(localStorage.getItem("isChatHidden")).toBe("false");
  });

  it("sends a message and clears the field", async () => {
    const { user, calls } = setup();
    const input = screen.getByLabelText("Message");
    expect(input).toHaveAttribute("maxlength", "200");

    await user.type(input, "  hi all  {Enter}");

    expect(calls).toEqual([["chat:send", { text: "hi all" }]]);
    expect(input).toHaveValue("");
  });

  it("sends a message once, however often Enter is pressed", async () => {
    let answer: (reply: { ok: true }) => void = () => {};
    const send = vi.fn(
      () =>
        new Promise<{ ok: true }>((resolve) => {
          answer = resolve;
        }),
    );
    render(
      <Provider store={createTestStore()}>
        <Chat
          view={roomView()}
          send={send as unknown as VersusSend}
          variant="lobby"
        />
      </Provider>,
    );
    const user = userEvent.setup();
    const input = screen.getByLabelText("Message");

    await user.type(input, "hi{Enter}{Enter}{Enter}");
    expect(send).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();

    // Typing on while waiting stays when the answer comes.
    await user.type(input, " there");
    await act(async () => answer({ ok: true }));
    expect(input).toHaveValue("hi there");
    expect(screen.getByRole("button", { name: "Send" })).toBeEnabled();
  });

  it("is a log that screen readers follow", () => {
    setup({ chat: [message(1, "hello")] });
    expect(screen.getByRole("log", { name: "Room chat" })).toHaveTextContent(
      "hello",
    );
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
