import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import Config from "../../../configs/config";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  VersusAck,
  VersusFailure,
  VersusRequests,
  VersusSend,
} from "../../../types/versus";
import { openSealed } from "./assetCrypto";
import { parseRoomCode } from "../logic/roomCode";
import { initialVersusState, versusReducer } from "./versusReducer";

const CODE_KEY = "versusRoomCode";
const ACK_TIMEOUT_MS = 10_000;
const RETRY_MS = 3000;
// The server holds a dropped player's seat for 30 s, so waits stay well below it.
const MAX_RETRY_MS = 15_000;

// Random, so clients the server turned away together don't all come back at once.
const backoffMs = (failures: number): number =>
  Math.min(RETRY_MS * 2 ** failures, MAX_RETRY_MS) * (0.5 + Math.random() / 2);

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

// What the player asked for, sent once there is a connection.
type Pending = { event: "room:create" } | { event: "room:join"; code: string };

const isTemporary = (failure: VersusFailure): boolean =>
  failure.error === "RATE_LIMITED" || failure.error === "INTERNAL";

export type VersusOptions = {
  inviteCode: string | undefined;
  // False until there is a player profile to authenticate with.
  enabled: boolean;
};

export function useVersusSocket({ inviteCode, enabled }: VersusOptions) {
  const [state, dispatch] = useReducer(versusReducer, initialVersusState);
  const isExpected = () =>
    enabled &&
    (inviteCode !== undefined || sessionStorage.getItem(CODE_KEY) !== null);
  const [joining, setJoining] = useState(isExpected);
  // The server is only connected to for a room, so idle visitors cost nothing.
  const [isOpen, setOpen] = useState(isExpected);
  const [isBusy, setBusy] = useState(false);
  const pending = useRef<Pending | null>(null);
  const [joinError, setJoinError] = useState<VersusFailure | null>(null);
  const [createError, setCreateError] = useState<VersusFailure | null>(null);
  const [session, setSession] = useState(0);
  const socketRef = useRef<VersusSocket | null>(null);
  const readied = useRef(new Set<string>());
  // Only read when a connection opens, so replacing the URL doesn't reconnect.
  const invite = useRef(inviteCode);

  useEffect(() => {
    invite.current = inviteCode;
  }, [inviteCode]);

  const close = useCallback(() => {
    pending.current = null;
    setBusy(false);
    setOpen(false);
  }, []);

  const ask = useCallback(
    (socket: VersusSocket, action: Pending) => {
      pending.current = null;
      const answer =
        action.event === "room:create"
          ? request(socket, "room:create", {})
          : request(socket, "room:join", { code: action.code });
      void answer.then((reply) => {
        if (socketRef.current !== socket) return;
        setBusy(false);
        if (reply.ok) {
          sessionStorage.setItem(CODE_KEY, reply.roomCode);
          return;
        }
        if (action.event === "room:create") setCreateError(reply);
        else setJoinError(reply);
        close();
      });
    },
    [close],
  );

  useEffect(() => {
    if (!enabled || !isOpen) return;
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
    // One retry at a time, waiting longer until the room answers again.
    let retry: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    const later = (run: () => void) => {
      clearTimeout(retry);
      retry = setTimeout(run, backoffMs(failures));
      failures += 1;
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
        close();
      });
    };

    socket.on("connect", () => {
      // Connecting does whatever the pending retry was going to.
      clearTimeout(retry);
      dispatch({ type: "connected" });
      if (pending.current) {
        ask(socket, pending.current);
        return;
      }
      const link = invite.current;
      const invited = link === undefined ? null : parseRoomCode(link);
      if (link !== undefined && invited === null) {
        setJoinError({ ok: false, error: "ROOM_NOT_FOUND" });
      }
      const code = invited ?? sessionStorage.getItem(CODE_KEY);
      setJoining(code !== null);
      if (code !== null) rejoin(code, invited !== null);
      else close();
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
        close();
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
      failures = 0;
      sessionStorage.setItem(CODE_KEY, view.code);
      setJoining(false);
      setJoinError(null);
      setCreateError(null);
      dispatch({ type: "state", view, receivedAt: Date.now() });
    });
    socket.on("round:asset", (payload) => {
      dispatch({ type: "asset", payload });
    });
    socket.on("round:stage", ({ roundId, assetId, stage, blur, image }) => {
      dispatch({
        type: "picture",
        picture: {
          roundId,
          assetId,
          stage,
          blur,
          src: `data:image/webp;base64,${image}`,
        },
      });
    });
    socket.on("room:removed", ({ reason }) => {
      sessionStorage.removeItem(CODE_KEY);
      dispatch({
        type: "exit",
        reason: reason === "closed" ? "room_closed" : "kicked",
      });
      close();
    });
    socket.on("session:replaced", () => {
      isReplaced = true;
      dispatch({ type: "exit", reason: "replaced" });
      close();
    });

    return () => {
      isDisposed = true;
      clearTimeout(retry);
      socket.io.off("reconnect_attempt", onAttempt);
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [enabled, isOpen, session, ask, close]);

  const send = useCallback<VersusSend>((event, body) => {
    const socket = socketRef.current;
    return socket
      ? request(socket, event, body)
      : Promise.resolve<VersusFailure>(FAILED);
  }, []);

  const roundId =
    state.room?.phase === "preparing_round" ? state.room.round?.id : undefined;
  const { asset } = state;

  // The sealed picture is all a round needs before it starts.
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
    ready();
  }, [roundId, asset, send]);

  // Strings, so a new snapshot with the same key doesn't restart the opening.
  const keyId = state.room?.round?.asset?.id;
  const key = state.room?.round?.asset?.key;
  const sealed = asset?.asset.kind === "sealed" ? asset : null;
  const hasPicture = keyId !== undefined && state.picture?.assetId === keyId;

  useEffect(() => {
    if (!keyId || !key || !sealed || hasPicture) return;
    const { roundId: sealedRound, asset: picture } = sealed;
    if (picture.kind !== "sealed" || picture.id !== keyId) return;
    let isCurrent = true;
    void openSealed(picture, key).then((src) => {
      if (!isCurrent || src === null) return;
      dispatch({
        type: "picture",
        picture: {
          roundId: sealedRound,
          assetId: picture.id,
          stage: 0,
          blur: picture.maxBlur,
          src,
        },
      });
    });
    return () => {
      isCurrent = false;
    };
  }, [keyId, key, sealed, hasPicture]);

  const start = (action: Pending) => {
    setJoinError(null);
    setCreateError(null);
    setBusy(true);
    const socket = socketRef.current;
    if (socket?.connected) {
      ask(socket, action);
      return;
    }
    pending.current = action;
    if (!isOpen) {
      dispatch({ type: "restart" });
      setOpen(true);
    }
  };

  return {
    state,
    joining,
    joinError,
    createError,
    isBusy,
    send,
    create: () => start({ event: "room:create" }),
    join: (code: string) => start({ event: "room:join", code }),
    // However the server answers, or without a connection to ask on: closing
    // the socket makes it hold the seat for a while and then give it up.
    leave: () => {
      const leaveLocally = () => {
        sessionStorage.removeItem(CODE_KEY);
        dispatch({ type: "left" });
        close();
      };
      if (socketRef.current?.connected) {
        void send("room:leave", {}).then(leaveLocally);
      } else {
        leaveLocally();
      }
    },
    // Gives up on a room that can't be reached, and forgets the invite.
    cancel: () => {
      sessionStorage.removeItem(CODE_KEY);
      invite.current = undefined;
      dispatch({ type: "restart" });
      setJoinError(null);
      setCreateError(null);
      setJoining(false);
      close();
    },
    // Back from an exit screen, or another try at connecting.
    restart: () => {
      dispatch({ type: "restart" });
      setJoinError(null);
      setCreateError(null);
      const hasRoom =
        invite.current !== undefined ||
        sessionStorage.getItem(CODE_KEY) !== null;
      setJoining(hasRoom);
      setOpen(hasRoom || pending.current !== null);
      setSession((previous) => previous + 1);
    },
  };
}
