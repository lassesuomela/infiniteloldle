import type {
  VersusRoomUpdate,
  VersusRoomView,
  VersusRoundAsset,
} from "../../../types/versus";

export type VersusExit = "kicked" | "room_closed" | "replaced" | "unauthorized";

export type VersusPicture = {
  roundId: string;
  assetId: string;
  stage: number;
  // Gaussian sigma already in the picture, as a share of its width.
  blur: number;
  src: string;
};

export type VersusState = {
  // "rejoining" is back online but not yet answered by the room.
  connection:
    "connecting" | "connected" | "reconnecting" | "rejoining" | "failed";
  attempt: number;
  disconnectedAt: number | null;
  room: VersusRoomView | null;
  asset: VersusRoundAsset | null;
  // The sharpest stage of the round's picture this client has.
  picture: VersusPicture | null;
  // Server time minus this client's time.
  clockOffset: number;
  // When the latest snapshot arrived, by this client's clock.
  receivedAt: number;
  exit: VersusExit | null;
};

export type VersusAction =
  | { type: "connected" }
  | { type: "disconnected"; at: number }
  | { type: "connectFailed" }
  | { type: "reconnectAttempt"; attempt: number }
  | { type: "state"; view: VersusRoomUpdate; receivedAt: number }
  | { type: "asset"; payload: VersusRoundAsset }
  | { type: "picture"; picture: VersusPicture }
  | { type: "exit"; reason: VersusExit }
  | { type: "left" }
  | { type: "restart" };

export const initialVersusState: VersusState = {
  connection: "connecting",
  attempt: 0,
  disconnectedAt: null,
  room: null,
  asset: null,
  picture: null,
  clockOffset: 0,
  receivedAt: 0,
  exit: null,
};

// A sample this far below the estimate means this client's clock was changed,
// not that the snapshot was slow.
const CLOCK_CHANGED_MS = 5000;

// Each sample is short by the time the snapshot spent on its way, so the
// highest one is the closest. Taking every sample would rewind the timers
// whenever a snapshot is slower than the one before.
const estimateOffset = (previous: number | null, sample: number): number =>
  previous === null || previous - sample > CLOCK_CHANGED_MS
    ? sample
    : Math.max(previous, sample);

/**
 * The room after a snapshot. The server leaves out the pieces this client
 * already holds, so they are kept from `previous`; a snapshot for another room
 * has nothing to keep them from, and the server sends those whole.
 */
export function applyUpdate(
  previous: VersusRoomView | null,
  update: VersusRoomUpdate,
): VersusRoomView {
  const kept = previous?.code === update.code ? previous : null;
  return {
    ...update,
    me: { ...update.me, guesses: update.me.guesses ?? kept?.me.guesses ?? [] },
    history: update.history ?? kept?.history ?? [],
    chat: update.chat ?? kept?.chat ?? [],
    hiddenChatters: update.hiddenChatters ?? kept?.hiddenChatters ?? [],
  };
}

export function versusReducer(
  state: VersusState,
  action: VersusAction,
): VersusState {
  switch (action.type) {
    case "connected":
      // In a room, the socket is back before the room is.
      return state.room
        ? { ...state, connection: "rejoining", attempt: 0 }
        : {
            ...state,
            connection: "connected",
            attempt: 0,
            disconnectedAt: null,
          };
    case "disconnected":
      return {
        ...state,
        connection: "reconnecting",
        disconnectedAt: state.disconnectedAt ?? action.at,
      };
    case "connectFailed":
      return state.connection === "reconnecting" ||
        state.connection === "rejoining"
        ? state
        : { ...state, connection: "failed" };
    case "reconnectAttempt":
      return { ...state, attempt: action.attempt };
    case "state": {
      const { view } = action;
      const isStale =
        state.room?.code === view.code && view.version <= state.room.version;
      if (isStale) return state;
      return {
        ...state,
        connection:
          state.connection === "rejoining" ? "connected" : state.connection,
        disconnectedAt:
          state.connection === "rejoining" ? null : state.disconnectedAt,
        room: applyUpdate(state.room, view),
        clockOffset: estimateOffset(
          state.room?.code === view.code ? state.clockOffset : null,
          view.serverNow - action.receivedAt,
        ),
        receivedAt: action.receivedAt,
        exit: null,
      };
    }
    case "asset": {
      const { asset } = action.payload;
      // Sent again after a rejoin: what is already shown stays.
      const isSame =
        asset.kind === "sealed" && state.picture?.assetId === asset.id;
      return {
        ...state,
        asset: action.payload,
        picture: isSame ? state.picture : null,
      };
    }
    case "picture": {
      const { picture } = action;
      const asset = state.asset?.asset;
      const isCurrent =
        state.asset?.roundId === picture.roundId &&
        asset?.kind === "sealed" &&
        asset.id === picture.assetId;
      if (!isCurrent || (state.picture?.stage ?? -1) >= picture.stage) {
        return state;
      }
      return { ...state, picture };
    }
    case "exit":
      return {
        ...state,
        exit: action.reason,
        room: null,
        asset: null,
        picture: null,
      };
    case "left":
      return { ...state, room: null, asset: null, picture: null };
    case "restart":
      return initialVersusState;
  }
}
