import { act, cleanup, renderHook } from "@testing-library/react";
import { io } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VersusRoundAsset } from "../../types/versus";
import { FakeSocket } from "./fakeSocket";
import { roomView, round } from "./testData";
import { useVersusSocket, type VersusOptions } from "./useVersusSocket";

vi.mock("socket.io-client", () => ({ io: vi.fn() }));

const CODE_KEY = "versusRoomCode";

let sockets: FakeSocket[] = [];
let images: { src: string; onload: (() => void) | null }[] = [];

class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private value = "";
  get src() {
    return this.value;
  }
  set src(value: string) {
    this.value = value;
    images.push(this);
  }
}

beforeEach(() => {
  sockets = [];
  images = [];
  sessionStorage.clear();
  localStorage.setItem("token", "secret");
  vi.stubGlobal("Image", FakeImage);
  vi.mocked(io).mockImplementation(() => {
    const socket = new FakeSocket();
    sockets.push(socket);
    return socket as unknown as ReturnType<typeof io>;
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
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

const preparing = (version: number, mode: "splash" | "champion" = "splash") =>
  roomView({
    version,
    phase: "preparing_round",
    round: round({ mode, startsAt: null, endsAt: null }),
  });

const imageAsset: VersusRoundAsset = {
  roundId: "round-1",
  mode: "splash",
  asset: { kind: "image", base64: "AAAA" },
};

describe("connecting", () => {
  it("does not connect without a player profile", () => {
    setup({ enabled: false });
    expect(io).not.toHaveBeenCalled();
  });

  it("uses a websocket to the API origin, with the token", () => {
    const { fire, result } = setup();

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

  it("disconnects when the page is left", () => {
    const { socket, unmount } = setup();
    unmount();
    expect(socket().disconnects).toBe(1);
  });

  it("tries again after a rate limited handshake", async () => {
    vi.useFakeTimers();
    const { socket, fire, result } = setup();
    socket().active = false;

    fire("connect_error", new Error("RATE_LIMITED"));
    expect(result.current.state.connection).toBe("failed");
    expect(socket().connects).toBe(0);

    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(socket().connects).toBe(1);
  });

  it("stops on an authentication failure", async () => {
    vi.useFakeTimers();
    const { socket, fire, result } = setup();
    socket().active = false;

    fire("connect_error", new Error("UNAUTHORIZED"));
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    expect(result.current.state.exit).toBe("unauthorized");
    expect(socket().connects).toBe(0);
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
    const { fire, reply, result } = setup();

    fire("connect");
    fire("room:state", roomView());
    await reply("room:join", { ok: false, error: "ROOM_NOT_FOUND" });

    expect(result.current.state).toMatchObject({
      exit: "room_closed",
      room: null,
    });
    expect(sessionStorage.getItem(CODE_KEY)).toBeNull();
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

  it("stores the code of a created room", async () => {
    const { fire, reply, result } = setup();
    fire("connect");

    act(() => result.current.create());
    await reply("room:create", { ok: true, roomCode: "NEWROOM1" });

    expect(sessionStorage.getItem(CODE_KEY)).toBe("NEWROOM1");
  });
});

describe("leaving a room", () => {
  it("forgets it on leave", async () => {
    const { fire, reply, result } = setup();
    fire("connect");
    fire("room:state", roomView());
    expect(sessionStorage.getItem(CODE_KEY)).toBe("QX7K2M9P");

    act(() => result.current.leave());
    await reply("room:leave", { ok: true });

    expect(result.current.state.room).toBeNull();
    expect(sessionStorage.getItem(CODE_KEY)).toBeNull();
  });

  it("forgets it when kicked", () => {
    const { fire, result } = setup();
    fire("connect");
    fire("room:state", roomView());

    fire("room:removed", { reason: "kicked" });

    expect(result.current.state.exit).toBe("kicked");
    expect(sessionStorage.getItem(CODE_KEY)).toBeNull();
  });

  it("keeps it when another tab takes over, and rejoins on restart", () => {
    const { socket, fire, result } = setup();
    fire("connect");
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

describe("round:ready", () => {
  it("is sent once, after the image has loaded", () => {
    const { socket, fire } = setup();
    fire("connect");

    fire("round:asset", imageAsset);
    fire("room:state", preparing(1));
    expect(socket().of("round:ready")).toHaveLength(0);
    expect(images[0]?.src).toBe("data:image/webp;base64,AAAA");

    return act(async () => images[0]?.onload?.()).then(() => {
      fire("room:state", preparing(2));
      fire("round:asset", imageAsset);
      expect(
        socket()
          .of("round:ready")
          .map((m) => m.body),
      ).toEqual([{ roundId: "round-1" }]);
    });
  });

  it("is sent at once for a champion round", async () => {
    const { socket, fire } = setup();
    fire("connect");

    fire("room:state", preparing(1, "champion"));
    await act(async () => {
      socket().fire("round:asset", {
        roundId: "round-1",
        mode: "champion",
        asset: { kind: "none" },
      });
    });

    expect(socket().of("round:ready")).toHaveLength(1);
    expect(images).toHaveLength(0);
  });

  it("is retried when rate limited", async () => {
    vi.useFakeTimers();
    const { socket, fire, reply } = setup();
    fire("connect");
    fire("room:state", preparing(1));
    fire("round:asset", imageAsset);
    await act(async () => images[0]?.onload?.());

    await reply("round:ready", { ok: false, error: "RATE_LIMITED" });
    await act(() => vi.advanceTimersByTimeAsync(5000));

    expect(socket().of("round:ready")).toHaveLength(2);
  });
});

describe("send", () => {
  it("resolves with the reply, and with INTERNAL on a timeout", async () => {
    const { socket, fire, result } = setup();
    fire("connect");

    const guess = result.current.send("guess:submit", { guess: "Ahri" });
    socket().reply("guess:submit", { ok: false, error: "PAUSED" });
    await expect(guess).resolves.toEqual({ ok: false, error: "PAUSED" });

    const chat = result.current.send("chat:send", { text: "hi" });
    socket().of("chat:send")[0]?.ack(new Error("timeout"));
    await expect(chat).resolves.toEqual({ ok: false, error: "INTERNAL" });
  });
});
