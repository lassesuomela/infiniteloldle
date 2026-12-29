import { applyUpdate } from "../../helpers/versusClient";
import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import { io, type Socket } from "socket.io-client";
import cache from "../../../cache/cache";
import { logger } from "../../../configs/logger";
import { SOCKET_LIMITS } from "../../../configs/versus";
import * as userV2 from "../../../models/v2/user";
import { loadContent } from "../../../services/versus/content";
import { RULES } from "../../../services/versus/room";
import {
  createVersusStatsRecorder,
  getVersusStats,
} from "../../../services/versus/stats";
import { attachVersus } from "../../../sockets/versus";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  VersusRoomView,
} from "../../../types/versus";
import { userFixture } from "../../helpers/fixtures";
import { answerName, fakeContent } from "../../helpers/versus";

jest.mock("../../../models/v2/user");
jest.mock("../../../services/versus/content");

type Client = Socket<ServerToClientEvents, ClientToServerEvents> & {
  state?: VersusRoomView;
  seen: unknown[];
};

// Shaped like a real token: randomBytes(46) in base64 is 62 characters and "==".
const tokenFor = (id: number) => `T${String(id).padStart(61, "0")}==`;
const idOf = (token: string) => Number(token.slice(1, 62));

let server: Server;
let versus: ReturnType<typeof attachVersus>;
let url: string;
const clients: Client[] = [];

beforeEach(async () => {
  jest.resetAllMocks();
  jest.restoreAllMocks();
  await cache.flush();
  jest.replaceProperty(RULES, "countdownMs", 20);
  jest.mocked(userV2.findByToken).mockImplementation(async (token) => {
    const id = idOf(token);
    return id ? userFixture({ id, nickname: `Player${id}`, token }) : null;
  });
  let n = 0;
  jest.mocked(loadContent).mockImplementation(async () => fakeContent(++n));
  server = createServer();
  versus = attachVersus(server);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  for (const client of clients.splice(0)) client.disconnect();
  await versus.close();
  server.close();
});

function open(auth: object, ip = "10.0.0.1"): Client {
  const client = io(url, {
    auth: { ...auth },
    transports: ["websocket"],
    reconnection: false,
    extraHeaders: { "x-real-ip": ip },
  }) as Client;
  client.seen = [];
  client.on("room:state", (update) => {
    client.state = applyUpdate(client.state, update);
  });
  client.onAny((...message) => client.seen.push(message));
  clients.push(client);
  return client;
}

const connected = (client: Client) =>
  new Promise<string>((resolve) => {
    client.on("connect", () => resolve("connected"));
    client.on("connect_error", (error) => resolve(error.message));
  });

async function player(id: number, ip?: string): Promise<Client> {
  const client = open({ token: tokenFor(id) }, ip);
  await expect(connected(client)).resolves.toBe("connected");
  return client;
}

async function until(condition: () => boolean): Promise<void> {
  const deadline = Date.now() + 3000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("Timed out waiting");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

const ask = <E extends keyof ClientToServerEvents>(
  client: Client,
  event: E,
  payload: Parameters<ClientToServerEvents[E]>[0],
) =>
  new Promise<Parameters<Parameters<ClientToServerEvents[E]>[1]>[0]>(
    (resolve, reject) => {
      (client.timeout(2000) as Socket).emit(
        event,
        payload,
        (error: Error | null, reply: never) => {
          if (error) reject(error);
          else resolve(reply);
        },
      );
    },
  );

async function twoInARoom() {
  const host = await player(1);
  const guest = await player(2);
  const created = await ask(host, "room:create", {});
  if (!created.ok) throw new Error(created.error);
  await ask(guest, "room:join", { code: created.roomCode });
  return { host, guest, code: created.roomCode };
}

describe("connecting", () => {
  it.each([
    {},
    { token: "nobody" },
    { token: 5 },
    { token: "a".repeat(500) },
    { token: tokenFor(0) },
  ])("refuses %p", async (auth) => {
    await expect(connected(open(auth))).resolves.toBe("UNAUTHORIZED");
  });

  it.each([
    "token-1",
    "A".repeat(64),
    `${"A".repeat(61)}===`,
    `${"A".repeat(62)}=`,
    `${"A".repeat(61)}-==`,
    `${"A".repeat(62)}==\n`,
  ])("refuses the malformed token %p without a lookup", async (token) => {
    await expect(connected(open({ token }))).resolves.toBe("UNAUTHORIZED");

    expect(userV2.findByToken).not.toHaveBeenCalled();
  });

  it("refuses when the user lookup fails, without logging the token", async () => {
    const error = jest.spyOn(logger, "error").mockImplementation(() => {});
    jest.mocked(userV2.findByToken).mockRejectedValue(new Error("db down"));

    await expect(connected(open({ token: tokenFor(77) }))).resolves.toBe(
      "INTERNAL",
    );
    expect(error).toHaveBeenCalled();
    expect(JSON.stringify(error.mock.calls)).not.toContain(tokenFor(77));
  });

  it("caps connections from one address", async () => {
    jest.replaceProperty(SOCKET_LIMITS, "maxConnectionsPerAddress", 2);
    await player(1);
    await player(2);

    await expect(connected(open({ token: tokenFor(3) }))).resolves.toBe(
      "RATE_LIMITED",
    );
    await player(4, "10.0.0.2");
  });

  it("counts one IPv6 /56 as one address", async () => {
    jest.replaceProperty(SOCKET_LIMITS, "maxConnectionsPerAddress", 2);
    await player(1, "2001:db8:0:1::1");
    await player(2, "2001:db8:0:2::2");

    await expect(
      connected(open({ token: tokenFor(3) }, "2001:db8:0:ff::1")),
    ).resolves.toBe("RATE_LIMITED");
    await player(4, "2001:db8:0:100::1");
  });

  it("refuses every connection past the server's cap", async () => {
    jest.replaceProperty(SOCKET_LIMITS, "maxConnections", 2);
    await player(1, "10.0.0.1");
    await player(2, "10.0.0.2");

    await expect(
      connected(open({ token: tokenFor(3) }, "10.0.0.3")),
    ).resolves.toBe("SERVER_FULL");
    expect(userV2.findByToken).toHaveBeenCalledTimes(2);
  });

  it("refuses the polling transport", async () => {
    const client = io(url, {
      auth: { token: tokenFor(1) },
      transports: ["polling"],
      reconnection: false,
    });
    clients.push(client as Client);

    await expect(
      new Promise<string>((resolve) => {
        client.on("connect", () => resolve("connected"));
        client.on("connect_error", () => resolve("refused"));
      }),
    ).resolves.toBe("refused");
  });
});

describe("events", () => {
  const events = [
    "room:join",
    "room:kick",
    "room:settings",
    "room:ready",
    "game:start",
    "round:ready",
    "guess:submit",
    "chat:send",
  ] as const;

  it.each(events)("rejects a bad %s payload", async (event) => {
    const client = await player(1);

    const reply = await ask(client, event, "nonsense" as never);

    expect(reply).toEqual({ ok: false, error: "INVALID_PAYLOAD" });
  });

  it("survives an event without an ack", async () => {
    const client = await player(1);

    (client as Socket).emit("room:create");
    (client as Socket).emit("room:create", {});

    await until(() => client.state !== undefined);
  });

  it("reports a rejected action by its code", async () => {
    const client = await player(1);

    await expect(ask(client, "game:start", {})).resolves.toEqual({
      ok: false,
      error: "NOT_IN_ROOM",
    });
  });

  it("drops a client that sends an oversized message", async () => {
    const client = await player(1);

    client.emit("chat:send", { text: "a".repeat(10_000) }, () => {});

    await until(() => client.disconnected);
  });

  it("drops a client that floods packets, even unknown events", async () => {
    const client = await player(1);

    for (let n = 0; n < 200; n++) (client as Socket).emit("nonsense", n);

    await until(() => client.disconnected);
  });

  it("keeps a client that stays under the packet limit", async () => {
    const client = await player(1);

    for (let n = 0; n < 30; n++) (client as Socket).emit("nonsense", n);
    await ask(client, "room:create", {});

    expect(client.connected).toBe(true);
  });

  it("limits each user, across reconnects", async () => {
    const { host } = await twoInARoom();
    const replies = [];
    for (let n = 0; n < 6; n++) {
      replies.push(await ask(host, "chat:send", { text: "hi" }));
    }
    expect(replies.at(-1)).toEqual({ ok: false, error: "RATE_LIMITED" });

    host.disconnect();
    const again = await player(1);

    await expect(ask(again, "chat:send", { text: "hi" })).resolves.toEqual({
      ok: false,
      error: "RATE_LIMITED",
    });
  });
});

describe("sessions", () => {
  it("tells the others when a player drops, and lets them back", async () => {
    const { host, guest, code } = await twoInARoom();
    guest.disconnect();
    await until(() => host.state?.players[1]?.status === "disconnected");

    const back = await player(2);
    await ask(back, "room:join", { code });

    await until(() => back.state?.players[1]?.status === "connected");
  });

  it("keeps only the newest session of a user", async () => {
    const { host, guest, code } = await twoInARoom();
    let replaced = false;
    guest.on("session:replaced", () => {
      replaced = true;
    });

    const second = await player(2);

    await until(() => replaced && guest.disconnected);
    await until(() => host.state?.players[1]?.status === "disconnected");
    await ask(second, "room:join", { code });
    await until(() => host.state?.players[1]?.status === "connected");
  });

  it("tells a kicked player", async () => {
    const { host, guest } = await twoInARoom();
    let reason = "";
    guest.on("room:removed", (payload) => {
      reason = payload.reason;
    });

    await ask(host, "room:kick", { playerId: 2 });

    await until(() => reason === "kicked");
  });
});

describe("rooms per address", () => {
  it("counts the rooms of one IPv6 /56 together", async () => {
    for (let id = 1; id <= 4; id++) {
      const host = await player(id, `2001:db8:0:${id}::1`);
      await expect(ask(host, "room:create", {})).resolves.toMatchObject({
        ok: true,
      });
    }
    const fifth = await player(5, "2001:db8:0:5::1");

    await expect(ask(fifth, "room:create", {})).resolves.toEqual({
      ok: false,
      error: "RATE_LIMITED",
    });
  });

  it("refuses a fifth room and frees the slot when one closes", async () => {
    const first = await player(1);
    const others = [await player(2), await player(3), await player(4)];
    for (const host of [first, ...others]) {
      await expect(ask(host, "room:create", {})).resolves.toMatchObject({
        ok: true,
      });
    }
    const fifth = await player(5);

    await expect(ask(fifth, "room:create", {})).resolves.toEqual({
      ok: false,
      error: "RATE_LIMITED",
    });
    const elsewhere = await player(6, "10.0.0.2");
    await expect(ask(elsewhere, "room:create", {})).resolves.toMatchObject({
      ok: true,
    });

    await ask(first, "room:leave", {});

    await expect(ask(fifth, "room:create", {})).resolves.toMatchObject({
      ok: true,
    });
  });
});

describe("a round over sockets", () => {
  it("delivers the asset, takes guesses and hides the answer", async () => {
    const info = jest.spyOn(logger, "info");
    const warn = jest.spyOn(logger, "warn");
    const { host, guest } = await twoInARoom();
    await ask(host, "room:settings", { settings: { scoring: "speed" } });
    const roundIds: string[] = [];
    for (const client of [host, guest]) {
      client.on("round:asset", ({ roundId }) => {
        roundIds.push(roundId);
        client.emit("round:ready", { roundId }, () => {});
      });
    }
    await ask(host, "game:start", { force: true });
    await until(
      () =>
        host.state?.phase === "in_round" &&
        Date.now() > (host.state.round?.startsAt ?? Infinity),
    );
    expect(roundIds).toHaveLength(2);

    await expect(
      ask(guest, "guess:submit", { guess: "Ahri" }),
    ).resolves.toEqual({ ok: true, correct: false });
    await expect(
      ask(host, "guess:submit", { guess: answerName(1) }),
    ).resolves.toEqual({ ok: true, correct: true });

    await until(() => guest.state?.players[0]?.solvedInMs !== null);
    expect(JSON.stringify(guest.seen)).not.toMatch(/Answer1|Key1|Title1/);
    expect(JSON.stringify([info.mock.calls, warn.mock.calls])).not.toMatch(
      /T0{50}|Ahri|Answer1/,
    );
  });
});

describe("statistics", () => {
  const lastHour = async () => (await getVersusStats()).hourly.at(-1);

  it("serves the live numbers", async () => {
    await twoInARoom();

    const { live, peaks } = await getVersusStats();

    expect(live).toEqual({
      connections: 2,
      players: 2,
      rooms: 1,
      lobbies: 1,
      playing: 0,
      finished: 0,
    });
    expect(peaks.connections.value).toBe(2);
    expect(peaks.players.value).toBe(2);
    expect(peaks.rooms.value).toBe(1);
  });

  it("remembers a peak that is over before anyone asks", async () => {
    const client = await player(1);
    client.disconnect();
    await until(() => client.disconnected);

    const deadline = Date.now() + 3000;
    let remaining = 1;
    while (remaining > 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      remaining = (await getVersusStats()).live.connections;
    }
    expect(remaining).toBe(0);
    expect((await getVersusStats()).peaks.connections.value).toBe(1);
  });

  it("counts rooms created and games started", async () => {
    const { host } = await twoInARoom();

    await ask(host, "game:start", { force: true });

    expect(await lastHour()).toMatchObject({
      roomsCreated: 1,
      gamesStarted: 1,
      playing: 1,
      refused: 0,
    });
  });

  it("counts only the refusals that mean the server is full", async () => {
    jest.replaceProperty(SOCKET_LIMITS, "maxConnections", 1);
    jest.replaceProperty(RULES, "maxRooms", 0);
    const host = await player(1);
    await expect(connected(open({ token: tokenFor(2) }))).resolves.toBe(
      "SERVER_FULL",
    );
    await expect(ask(host, "room:create", {})).resolves.toEqual({
      ok: false,
      error: "SERVER_FULL",
    });
    await ask(host, "game:start", {});

    expect(await lastHour()).toMatchObject({ refused: 2, roomsCreated: 0 });
  });

  it("stores the history when closed", async () => {
    await twoInARoom();

    await versus.close();

    const stored = await createVersusStatsRecorder(() => ({
      connections: 0,
      players: 0,
      rooms: 0,
      playing: 0,
    })).history();
    expect(stored.hourly.at(-1)).toMatchObject({
      connections: 2,
      roomsCreated: 1,
    });
    server = createServer();
    versus = attachVersus(server);
  });
});
