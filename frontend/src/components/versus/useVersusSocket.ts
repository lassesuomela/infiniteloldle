import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import Config from "../../configs/config";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  VersusAck,
  VersusFailure,
  VersusRequests,
  VersusSend,
} from "../../types/versus";
import { assetSrc, loadImage } from "./assets";
import { parseRoomCode } from "./roomCode";
import { initialVersusState, versusReducer } from "./versusReducer";

const CODE_KEY = "versusRoomCode";
const ACK_TIMEOUT_MS = 10_000;
const RETRY_MS = 3000;

type VersusSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const FAILED: VersusFailure = { ok: false, error: "INTERNAL" };

function request<E extends keyof VersusRequests>(
  socket: VersusSocket,
  event: E,
  body: VersusRequests[E]["body"],
): Promise<VersusAck<VersusRequests[E]["data"]>> {
  // socket.io's types can't follow a generic event name through `timeout`.
  const emitter = socket.timeout(ACK_TIMEOUT_MS) as unknown as {
    emit: (
      name: E,
      payload: VersusRequests[E]["body"],
      ack: (
        error: Error | null,
        reply: VersusAck<VersusRequests[E]["data"]>,
      ) => void,
    ) => void;
  };
  return new Promise((resolve) => {
    emitter.emit(event, body, (error, reply) => {
      resolve(error ? FAILED : reply);
    });
  });
}

const isTemporary = (failure: VersusFailure): boolean =>
  failure.error === "RATE_LIMITED" || failure.error === "INTERNAL";

export type VersusOptions = {
  inviteCode: string | undefined;
  // False until there is a player profile to authenticate with.
  enabled: boolean;
};

export function useVersusSocket({ inviteCode, enabled }: VersusOptions) {
  const [state, dispatch] = useReducer(versusReducer, initialVersusState);
  const [joining, setJoining] = useState(
    () =>
      enabled &&
      (inviteCode !== undefined || sessionStorage.getItem(CODE_KEY) !== null),
  );
  const [joinError, setJoinError] = useState<VersusFailure | null>(null);
  const [session, setSession] = useState(0);
  const socketRef = useRef<VersusSocket | null>(null);
  const readied = useRef(new Set<string>());
  // Only read when a connection opens, so replacing the URL doesn't reconnect.
  const invite = useRef(inviteCode);

  useEffect(() => {
    invite.current = inviteCode;
  }, [inviteCode]);

  useEffect(() => {
    if (!enabled) return;
    const socket: VersusSocket = io(
      new URL(Config.url, window.location.href).origin,
      {
        // WebSockets aren't subject to CORS, unlike the polling fallback.
        transports: ["websocket"],
        auth: (send) => send({ token: localStorage.getItem("token") }),
      },
    );
    socketRef.current = socket;
    let isDisposed = false;
    let isReplaced = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (run: () => void) => {
      timers.push(setTimeout(run, RETRY_MS));
    };

    const rejoin = (code: string, isInvite: boolean) => {
      void request(socket, "room:join", { code }).then((reply) => {
        if (isDisposed) return;
        if (!reply.ok && isTemporary(reply)) {
          // After a dropped connection the next connect rejoins instead.
          later(() => {
            if (socket.connected) rejoin(code, isInvite);
          });
          return;
        }
        setJoining(false);
        if (reply.ok) {
          sessionStorage.setItem(CODE_KEY, reply.roomCode);
          return;
        }
        if (sessionStorage.getItem(CODE_KEY) === code) {
          sessionStorage.removeItem(CODE_KEY);
        }
        if (!isInvite && reply.error === "ROOM_NOT_FOUND") {
          dispatch({ type: "exit", reason: "room_closed" });
        } else {
          dispatch({ type: "left" });
          setJoinError(reply);
        }
      });
    };

    socket.on("connect", () => {
      dispatch({ type: "connected" });
      const link = invite.current;
      const invited = link === undefined ? null : parseRoomCode(link);
      if (link !== undefined && invited === null) {
        setJoinError({ ok: false, error: "ROOM_NOT_FOUND" });
      }
      const code = invited ?? sessionStorage.getItem(CODE_KEY);
      setJoining(code !== null);
      if (code !== null) rejoin(code, invited !== null);
    });
    socket.on("disconnect", (reason) => {
      if (isReplaced || reason === "io client disconnect") return;
      dispatch({ type: "disconnected", at: Date.now() });
      // socket.io only reconnects by itself when the server didn't close it.
      if (reason === "io server disconnect") later(() => socket.connect());
    });
    socket.on("connect_error", (error) => {
      if (error.message === "UNAUTHORIZED") {
        sessionStorage.removeItem(CODE_KEY);
        dispatch({ type: "exit", reason: "unauthorized" });
        return;
      }
      dispatch({ type: "connectFailed" });
      // Nor does it retry when the server refused the handshake.
      if (!socket.active) later(() => socket.connect());
    });
    const onAttempt = (attempt: number) => {
      dispatch({ type: "reconnectAttempt", attempt });
    };
    socket.io.on("reconnect_attempt", onAttempt);

    socket.on("room:state", (view) => {
      sessionStorage.setItem(CODE_KEY, view.code);
      setJoining(false);
      setJoinError(null);
      dispatch({ type: "state", view, receivedAt: Date.now() });
    });
    socket.on("round:asset", (payload) => {
      dispatch({ type: "asset", payload });
    });
    socket.on("room:removed", () => {
      sessionStorage.removeItem(CODE_KEY);
      dispatch({ type: "exit", reason: "kicked" });
    });
    socket.on("session:replaced", () => {
      isReplaced = true;
      dispatch({ type: "exit", reason: "replaced" });
    });

    return () => {
      isDisposed = true;
      for (const timer of timers) clearTimeout(timer);
      socket.io.off("reconnect_attempt", onAttempt);
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [enabled, session]);

  const send = useCallback<VersusSend>((event, body) => {
    const socket = socketRef.current;
    return socket
      ? request(socket, event, body)
      : Promise.resolve<VersusFailure>(FAILED);
  }, []);

  const roundId =
    state.room?.phase === "preparing_round" ? state.room.round?.id : undefined;
  const { asset } = state;

  useEffect(() => {
    if (!roundId || asset?.roundId !== roundId) return;
    if (readied.current.has(roundId)) return;
    readied.current.add(roundId);
    const ready = () => {
      void send("round:ready", { roundId }).then((reply) => {
        if (!reply.ok && reply.error === "RATE_LIMITED") {
          setTimeout(ready, RETRY_MS);
        }
      });
    };
    void loadImage(assetSrc(asset.asset)).then(ready);
  }, [roundId, asset, send]);

  const enter = (reply: VersusAck<{ roomCode: string }>) => {
    if (reply.ok) {
      sessionStorage.setItem(CODE_KEY, reply.roomCode);
    } else {
      setJoinError(reply);
    }
  };

  return {
    state,
    joining,
    joinError,
    send,
    create: () => {
      setJoinError(null);
      void send("room:create", {}).then(enter);
    },
    join: (code: string) => {
      setJoinError(null);
      void send("room:join", { code }).then(enter);
    },
    leave: () => {
      void send("room:leave", {}).then((reply) => {
        if (!reply.ok && reply.error !== "NOT_IN_ROOM") return;
        sessionStorage.removeItem(CODE_KEY);
        dispatch({ type: "left" });
      });
    },
    // Opens a new connection after an exit screen.
    restart: () => {
      dispatch({ type: "restart" });
      setJoinError(null);
      setJoining(sessionStorage.getItem(CODE_KEY) !== null);
      setSession((previous) => previous + 1);
    },
  };
}
