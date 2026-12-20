import type { VersusRoomView, VersusRoundAsset } from "../../types/versus";

export type VersusExit = "kicked" | "room_closed" | "replaced" | "unauthorized";

export type VersusState = {
  connection: "connecting" | "connected" | "reconnecting" | "failed";
  attempt: number;
  disconnectedAt: number | null;
  room: VersusRoomView | null;
  asset: VersusRoundAsset | null;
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
  | { type: "state"; view: VersusRoomView; receivedAt: number }
  | { type: "asset"; payload: VersusRoundAsset }
  | { type: "exit"; reason: VersusExit }
  | { type: "left" }
  | { type: "restart" };

export const initialVersusState: VersusState = {
  connection: "connecting",
  attempt: 0,
  disconnectedAt: null,
  room: null,
  asset: null,
  clockOffset: 0,
  receivedAt: 0,
  exit: null,
};

export function versusReducer(
  state: VersusState,
  action: VersusAction,
): VersusState {
  switch (action.type) {
    case "connected":
      return {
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
      return state.connection === "reconnecting"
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
        room: view,
        clockOffset: view.serverNow - action.receivedAt,
        receivedAt: action.receivedAt,
        exit: null,
      };
    }
    case "asset":
      return { ...state, asset: action.payload };
    case "exit":
      return { ...state, exit: action.reason, room: null, asset: null };
    case "left":
      return { ...state, room: null, asset: null };
    case "restart":
      return initialVersusState;
  }
}
