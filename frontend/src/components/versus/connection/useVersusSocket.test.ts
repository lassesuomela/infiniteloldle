import { createCipheriv, randomBytes } from "node:crypto";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { io } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VersusErrorCode, VersusRoundAsset } from "../../../types/versus";
import { FakeSocket } from "../testing/fakeSocket";
import { roomView, round } from "../testing/testData";
import { useVersusSocket, type VersusOptions } from "./useVersusSocket";

vi.mock("socket.io-client", () => ({ io: vi.fn() }));

const CODE_KEY = "versusRoomCode";

let sockets: FakeSocket[] = [];

beforeEach(() => {
  sockets = [];
  sessionStorage.clear();
  localStorage.setItem("token", "secret");
  vi.mocked(io).mockImplementation(() => {
    const socket = new FakeSocket();
    sockets.push(socket);
    return socket as unknown as ReturnType<typeof io>;
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.mocked(io).mockReset();
});

function setup(options: Partial<VersusOptions> = {}) {
  const hook = renderHook(() =>
    useVersusSocket({ inviteCode: undefined, enabled: true, ...options }),
  );
  const socket = () => {
    const latest = sockets[sockets.length - 1];
    if (!latest) throw new Error("No socket");
    return latest;
  };
  const fire = (event: string, ...args: unknown[]) =>
    act(() => socket().fire(event, ...args));
  const reply = (...args: Parameters<FakeSocket["reply"]>) =>
    act(async () => socket().reply(...args));
  return { ...hook, socket, fire, reply };
}

// A socket only exists for a room, a create or a join.
function creating() {
  const hook = setup();
  act(() => hook.result.current.create());
  return hook;
}

// As after reloading the page in a room.
function inRoom() {
  sessionStorage.setItem(CODE_KEY, "QX7K2M9P");
  const hook = setup();
  hook.fire("connect");
  return hook;
}

const preparing = (version: number, mode: "splash" | "champion" = "splash") =>
  roomView({
    version,
    phase: "preparing_round",
    round: round({ mode, startsAt: null, endsAt: null }),
  });

const KEY = randomBytes(32);
const FIRST_STAGE = Buffer.from("first stage");

function sealedAsset(id = "asset-1"): VersusRoundAsset {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", KEY, iv);
  const data = Buffer.concat([
    cipher.update(FIRST_STAGE),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  return {
    roundId: "round-1",
    mode: "splash",
    asset: {
      kind: "sealed",
      id,
      stages: 24,
      maxBlur: 0.026,
      iv: iv.toString("base64"),
      data: data.toString("base64"),
    },
  };
}

const imageAsset = sealedAsset();

const started = (version: number, key: string | null) =>
  roomView({
    version,
    phase: "in_round",
    round: round({
      startsAt: 0,
      asset: key === null ? null : { id: "asset-1", key },
    }),
  });

describe("connecting", () => {
  it("does not connect without a player profile", () => {
    sessionStorage.setItem(CODE_KEY, "QX7K2M9P");
    setup({ enabled: false });
    expect(io).not.toHaveBeenCalled();
  });

  it("does not connect until the player asks for a room", () => {
    const { result } = setup();
    expect(io).not.toHaveBeenCalled();
    expect(result.current.isBusy).toBe(false);
  });

  it.each([
    ["an invite link", "QX7K2M9P", null],
    ["a room from before a reload", undefined, "QX7K2M9P"],
  ])("connects by itself for %s", (_name, inviteCode, stored) => {
    if (stored) sessionStorage.setItem(CODE_KEY, stored);
    setup({ inviteCode });
    expect(io).toHaveBeenCalledOnce();
  });

  it("uses a websocket to the API origin, with the token", () => {
    const { fire, result } = creating();

    const [url, options] = vi.mocked(io).mock.calls[0] ?? [];
    expect(url).not.toContain("/api");
    expect(options).toMatchObject({ transports: ["websocket"] });
    const auth = vi.fn();
    (options as unknown as { auth: (cb: typeof auth) => void }).auth(auth);
    expect(auth).toHaveBeenCalledWith({ token: "secret" });

    fire("connect");
    expect(result.current.state.connection).toBe("connected");
    expect(result.current.joining).toBe(false);
  });

  it("creates the room once, after connecting", async () => {
    const { socket, fire, reply, result } = creating();
    act(() => result.current.create());
    expect(io).toHaveBeenCalledOnce();
    expect(socket().of("room:create")).toHaveLength(0);
    expect(result.current.isBusy).toBe(true);

    fire("connect");
    expect(socket().of("room:create")).toHaveLength(1);
    await reply("room:create", { ok: true, roomCode: "NEWROOM1" });

    expect(sessionStorage.getItem(CODE_KEY)).toBe("NEWROOM1");
    expect(result.current.isBusy).toBe(false);
    expect(socket().disconnects).toBe(0);
  });

  it("joins the typed code after connecting", () => {
    const { socket, fire, result } = setup();
    act(() => result.current.join("QX7K2M9P"));

    fire("connect");

    expect(
      socket()
        .of("room:join")
        .map((m) => m.body),
    ).toEqual([{ code: "QX7K2M9P" }]);
  });

  it("disconnects when the page is left", () => {
    const { socket, unmount } = creating();
    unmount();
    expect(socket().disconnects).toBe(1);
  });

  it("tries again after a rate limited handshake", async () => {
    vi.useFakeTimers();
    const { socket, fire, result } = creating();
    socket().active = false;

    fire("connect_error", new Error("RATE_LIMITED"));
    expect(result.current.state.connection).toBe("failed");
    expect(socket().connects).toBe(0);

    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(socket().connects).toBe(1);

    fire("connect");
    expect(socket().of("room:create")).toHaveLength(1);
  });

  it("stops on an authentication failure", async () => {
    vi.useFakeTimers();
    const { socket, fire, result } = creating();
    socket().active = false;

    fire("connect_error", new Error("UNAUTHORIZED"));
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    expect(result.current.state.exit).toBe("unauthorized");
    expect(socket().connects).toBe(0);
    expect(socket().disconnects).toBe(1);
  });
});

describe("retrying", () => {
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  // The longest wait Math.random() allows, unless a test says otherwise.
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(1);
  });

  function refused() {
    const hook = creating();
    hook.socket().active = false;
    const refuse = () => hook.fire("connect_error", new Error("INTERNAL"));
    return { ...hook, refuse };
  }

  async function expectRetryAfter(
    socket: FakeSocket,
    ms: number,
  ): Promise<void> {
    const before = socket.connects;
    await wait(ms - 1);
    expect(socket.connects).toBe(before);
    await wait(1);
    expect(socket.connects).toBe(before + 1);
  }

  // One refusal after another, each expecting the next wait.
  async function expectWaits(
    hook: ReturnType<typeof refused>,
    [ms, ...rest]: number[],
  ): Promise<void> {
    if (ms === undefined) return;
    hook.refuse();
    await expectRetryAfter(hook.socket(), ms);
    await expectWaits(hook, rest);
  }

  it("waits longer after each refusal, up to 15 seconds", async () => {
    await expectWaits(refused(), [3000, 6000, 12_000, 15_000, 15_000]);
  });

  it("picks each wait at random, from half of it", async () => {
    vi.mocked(Math.random).mockReturnValue(0);
    await expectWaits(refused(), [1500, 3000, 6000, 7500]);
  });

  it("starts over once the room has answered", async () => {
    const { socket, fire, refuse } = refused();
    refuse();
    await expectRetryAfter(socket(), 3000);
    refuse();
    await expectRetryAfter(socket(), 6000);

    fire("connect");
    fire("room:state", roomView());
    fire("disconnect", "io server disconnect");

    await expectRetryAfter(socket(), 3000);
  });

  it("drops a pending rejoin when the reconnect rejoins anyway", async () => {
    sessionStorage.setItem(CODE_KEY, "QX7K2M9P");
    const { socket, fire, reply } = setup();
    fire("connect");
    await reply("room:join", { ok: false, error: "INTERNAL" });

    fire("disconnect", "transport close");
    fire("connect");
    await wait(60_000);

    expect(socket().of("room:join")).toHaveLength(2);
  });
});

describe("closing the connection", () => {
  it.each<["room:create" | "room:join", VersusErrorCode]>([
    ["room:create", "RATE_LIMITED"],
    ["room:join", "ROOM_NOT_FOUND"],
  ])("closes after a refused %s and opens again", async (event, error) => {
    const { socket, fire, reply, result } = setup();
    const ask = () =>
      act(() =>
        event === "room:create"
          ? result.current.create()
          : result.current.join("QX7K2M9P"),
      );
    ask();
    fire("connect");
    const first = socket();

    await reply(event, { ok: false, error });

    expect(first.disconnects).toBe(1);
    const { createError, joinError } = result.current;
    const [failed, other] =
      event === "room:create"
        ? [createError, joinError]
        : [joinError, createError];
    expect(failed).toMatchObject({ error });
    expect(other).toBeNull();
    expect(result.current.isBusy).toBe(false);

    ask();
    expect(sockets).toHaveLength(2);
    expect(result.current.joinError).toBeNull();
    expect(result.current.createError).toBeNull();
    fire("connect");
    expect(socket().of(event)).toHaveLength(1);
  });

  it("closes after a failed invite", async () => {
    const { socket, fire, reply } = setup({ inviteCode: "QX7K2M9P" });
    fire("connect");

    await reply("room:join", { ok: false, error: "ROOM_NOT_FOUND" });

    expect(socket().disconnects).toBe(1);
  });
});

describe("joining", () => {
  it("rejoins the stored room on every connect", async () => {
    sessionStorage.setItem(CODE_KEY, "QX7K2M9P");
    const { socket, fire, reply, result } = setup();

    fire("connect");
    expect(result.current.joining).toBe(true);
    await reply("room:join", { ok: true, roomCode: "QX7K2M9P" });
    expect(result.current.joining).toBe(false);

    fire("disconnect", "transport close");
    expect(result.current.state.connection).toBe("reconnecting");
    fire("connect");

    expect(
      socket()
        .of("room:join")
        .map((m) => m.body),
    ).toEqual([{ code: "QX7K2M9P" }, { code: "QX7K2M9P" }]);
  });

  it("joins the invite's room rather than the stored one", async () => {
    sessionStorage.setItem(CODE_KEY, "OLDROOM1");
    const { socket, fire, reply } = setup({ inviteCode: "qx7k2m9p" });

    fire("connect");
    await reply("room:join", { ok: true, roomCode: "QX7K2M9P" });

    expect(socket().of("room:join")[0]?.body).toEqual({ code: "QX7K2M9P" });
    expect(sessionStorage.getItem(CODE_KEY)).toBe("QX7K2M9P");
  });

  it("says why an invite failed", async () => {
    const { fire, reply, result } = setup({ inviteCode: "QX7K2M9P" });

    fire("connect");
    await reply("room:join", {
      ok: false,
      error: "ROOM_FULL",
      players: 6,
      maxPlayers: 6,
    });

    expect(result.current.joining).toBe(false);
    expect(result.current.joinError).toMatchObject({
      error: "ROOM_FULL",
      maxPlayers: 6,
    });
    expect(sessionStorage.getItem(CODE_KEY)).toBeNull();
  });

  it("shows that the room is gone when a rejoin finds nothing", async () => {
    sessionStorage.setItem(CODE_KEY, "QX7K2M9P");
    const { socket, fire, reply, result } = setup();

    fire("connect");
    fire("room:state", roomView());
    await reply("room:join", { ok: false, error: "ROOM_NOT_FOUND" });

    expect(result.current.state).toMatchObject({
      exit: "room_closed",
      room: null,
    });
    expect(sessionStorage.getItem(CODE_KEY)).toBeNull();
    expect(socket().disconnects).toBe(1);
  });

  it("retries a rate limited rejoin", async () => {
    vi.useFakeTimers();
    sessionStorage.setItem(CODE_KEY, "QX7K2M9P");
    const { socket, fire, reply, result } = setup();

    fire("connect");
    await reply("room:join", { ok: false, error: "RATE_LIMITED" });
    await act(() => vi.advanceTimersByTimeAsync(5000));

    expect(socket().of("room:join")).toHaveLength(2);
    expect(result.current.state.exit).toBeNull();
    expect(sessionStorage.getItem(CODE_KEY)).toBe("QX7K2M9P");
  });
});

describe("leaving a room", () => {
  it("forgets it and disconnects on leave", async () => {
    const { socket, fire, reply, result } = inRoom();
    fire("room:state", roomView());
    expect(sessionStorage.getItem(CODE_KEY)).toBe("QX7K2M9P");

    act(() => result.current.leave());
    await reply("room:leave", { ok: true });

    expect(result.current.state.room).toBeNull();
    expect(sessionStorage.getItem(CODE_KEY)).toBeNull();
    expect(socket().disconnects).toBe(1);
    expect(sockets).toHaveLength(1);
  });

  it("leaves without a connection to ask on", () => {
    const { socket, fire, result } = inRoom();
    fire("room:state", roomView());
    fire("disconnect", "transport close");

    act(() => result.current.leave());

    expect(socket().of("room:leave")).toHaveLength(0);
    expect(result.current.state.room).toBeNull();
    expect(sessionStorage.getItem(CODE_KEY)).toBeNull();
    expect(socket().disconnects).toBe(1);
  });

  it("leaves however the server answers", async () => {
    const { socket, fire, result } = inRoom();
    fire("room:state", roomView());

    act(() => result.current.leave());
    await act(async () => {
      socket().of("room:leave")[0]?.ack(new Error("timeout"));
    });

    expect(result.current.state.room).toBeNull();
    expect(sessionStorage.getItem(CODE_KEY)).toBeNull();
    expect(socket().disconnects).toBe(1);
  });

  it("gives up on a room that can't be reached", () => {
    sessionStorage.setItem(CODE_KEY, "QX7K2M9P");
    const { socket, result } = setup({ inviteCode: "QX7K2M9P" });
    expect(result.current.joining).toBe(true);

    act(() => result.current.cancel());

    expect(result.current.joining).toBe(false);
    expect(sessionStorage.getItem(CODE_KEY)).toBeNull();
    expect(socket().disconnects).toBe(1);
  });

  it("disconnects when kicked, and only reconnects when asked", () => {
    const { socket, fire, result } = inRoom();
    fire("room:state", roomView());

    fire("room:removed", { reason: "kicked" });

    expect(result.current.state.exit).toBe("kicked");
    expect(sessionStorage.getItem(CODE_KEY)).toBeNull();
    expect(socket().disconnects).toBe(1);

    act(() => result.current.restart());
    expect(result.current.state.exit).toBeNull();
    expect(sockets).toHaveLength(1);
  });

  it("shows the room as closed when it idled out", () => {
    const { fire, result } = inRoom();
    fire("room:state", roomView());

    fire("room:removed", { reason: "closed" });

    expect(result.current.state.exit).toBe("room_closed");
    expect(sessionStorage.getItem(CODE_KEY)).toBeNull();
  });

  it("can create a new lobby straight from being kicked", () => {
    const { socket, fire, result } = inRoom();
    fire("room:state", roomView());
    fire("room:removed", { reason: "kicked" });

    act(() => result.current.create());
    fire("connect");

    expect(result.current.state.exit).toBeNull();
    expect(sockets).toHaveLength(2);
    expect(socket().of("room:create")).toHaveLength(1);
  });

  it("keeps it when another tab takes over, and rejoins on restart", () => {
    const { socket, fire, result } = inRoom();
    fire("room:state", roomView());

    fire("session:replaced");
    fire("disconnect", "io server disconnect");

    expect(result.current.state.exit).toBe("replaced");
    expect(sessionStorage.getItem(CODE_KEY)).toBe("QX7K2M9P");

    act(() => result.current.restart());
    expect(sockets).toHaveLength(2);
    fire("connect");
    expect(socket().of("room:join")).toHaveLength(1);
  });
});

describe("coming back after a drop", () => {
  it("stays rejoining until the room answers", async () => {
    const { fire, reply, result } = inRoom();
    await reply("room:join", { ok: true, roomCode: "QX7K2M9P" });
    fire("room:state", roomView({ version: 1 }));
    expect(result.current.state.connection).toBe("connected");

    fire("disconnect", "transport close");
    expect(result.current.state.connection).toBe("reconnecting");

    fire("connect");
    expect(result.current.state).toMatchObject({
      connection: "rejoining",
      room: expect.anything() as unknown,
    });
    await reply("room:join", { ok: false, error: "INTERNAL" });
    expect(result.current.state.connection).toBe("rejoining");

    fire("room:state", roomView({ version: 2 }));
    expect(result.current.state).toMatchObject({
      connection: "connected",
      disconnectedAt: null,
    });
  });
});

describe("round:ready", () => {
  it("is sent once, as soon as the sealed picture has arrived", () => {
    const { socket, fire } = inRoom();

    fire("room:state", preparing(1));
    expect(socket().of("round:ready")).toHaveLength(0);
    fire("round:asset", imageAsset);
    fire("room:state", preparing(2));
    fire("round:asset", imageAsset);

    expect(
      socket()
        .of("round:ready")
        .map((m) => m.body),
    ).toEqual([{ roundId: "round-1" }]);
  });

  it("is sent at once for a champion round", () => {
    const { socket, fire } = inRoom();

    fire("room:state", preparing(1, "champion"));
    fire("round:asset", {
      roundId: "round-1",
      mode: "champion",
      asset: { kind: "none" },
    });

    expect(socket().of("round:ready")).toHaveLength(1);
  });

  it("is retried when rate limited", async () => {
    vi.useFakeTimers();
    const { socket, fire, reply } = inRoom();
    fire("room:state", preparing(1));
    fire("round:asset", imageAsset);

    await reply("round:ready", { ok: false, error: "RATE_LIMITED" });
    await act(() => vi.advanceTimersByTimeAsync(5000));

    expect(socket().of("round:ready")).toHaveLength(2);
  });
});

describe("the round's picture", () => {
  it("stays sealed until the key arrives, then opens", async () => {
    const { fire, result } = inRoom();
    fire("round:asset", imageAsset);
    fire("room:state", started(1, null));
    await act(async () => {});
    expect(result.current.state.picture).toBeNull();

    fire("room:state", started(2, KEY.toString("base64")));

    await waitFor(() =>
      expect(result.current.state.picture).toEqual({
        roundId: "round-1",
        assetId: "asset-1",
        stage: 0,
        blur: 0.026,
        src: `data:image/webp;base64,${FIRST_STAGE.toString("base64")}`,
      }),
    );
  });

  it("shows each sharper stage as it arrives", () => {
    const { fire, result } = inRoom();
    fire("round:asset", imageAsset);

    fire("round:stage", {
      roundId: "round-1",
      assetId: "asset-1",
      stage: 3,
      blur: 0.02,
      image: "AAAA",
    });

    expect(result.current.state.picture).toMatchObject({
      stage: 3,
      blur: 0.02,
      src: "data:image/webp;base64,AAAA",
    });
  });

  it("does not go back to the first stage once a sharper one is shown", async () => {
    const { fire, result } = inRoom();
    fire("round:asset", imageAsset);
    fire("round:stage", {
      roundId: "round-1",
      assetId: "asset-1",
      stage: 7,
      blur: 0.01,
      image: "AAAA",
    });

    fire("room:state", started(1, KEY.toString("base64")));
    await act(async () => {});

    expect(result.current.state.picture).toMatchObject({ stage: 7 });
  });
});

describe("send", () => {
  it("resolves with the reply, and with INTERNAL on a timeout", async () => {
    const { socket, result } = inRoom();

    const guess = result.current.send("guess:submit", { guess: "Ahri" });
    socket().reply("guess:submit", { ok: false, error: "PAUSED" });
    await expect(guess).resolves.toEqual({ ok: false, error: "PAUSED" });

    const chat = result.current.send("chat:send", { text: "hi" });
    socket().of("chat:send")[0]?.ack(new Error("timeout"));
    await expect(chat).resolves.toEqual({ ok: false, error: "INTERNAL" });
  });
});
