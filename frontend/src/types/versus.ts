import type { z } from "zod";
import type * as versus from "../schemas/versus";

export type VersusMode = z.infer<typeof versus.versusMode>;
export type VersusScoring = z.infer<typeof versus.versusScoring>;
export type VersusBlur = z.infer<typeof versus.versusBlur>;
export type VersusPhase = z.infer<typeof versus.versusPhase>;
export type VersusEndReason = z.infer<typeof versus.versusEndReason>;
export type VersusSettings = z.infer<typeof versus.versusSettings>;
export type VersusFeedback = z.infer<typeof versus.versusFeedback>;
export type VersusGuess = z.infer<typeof versus.versusGuess>;
export type VersusAnswer = z.infer<typeof versus.versusAnswer>;
export type VersusRoundResult = z.infer<typeof versus.versusRoundResult>;
export type VersusRoundSummary = z.infer<typeof versus.versusRoundSummary>;
export type VersusSettingChange = z.infer<typeof versus.versusSettingChange>;
export type VersusChatEntry = z.infer<typeof versus.versusChatEntry>;
export type VersusPlayer = z.infer<typeof versus.versusPlayer>;
export type VersusStanding = z.infer<typeof versus.versusStanding>;
export type VersusRoomView = z.infer<typeof versus.versusRoom>;
export const MAX_PLAYERS = 10;

export type VersusRoomUpdate = z.infer<typeof versus.versusRoomUpdate>;
export type VersusRound = NonNullable<VersusRoomView["round"]>;
export type VersusPause = NonNullable<VersusRoomView["pause"]>;
export type VersusRoundAsset = z.infer<typeof versus.versusRoundAsset>;
export type VersusSealedAsset = Extract<
  VersusRoundAsset["asset"],
  { kind: "sealed" }
>;
export type VersusRoundStage = z.infer<typeof versus.versusRoundStage>;
export type VersusErrorCode = z.infer<typeof versus.versusErrorCode>;
export type VersusFailure = z.infer<typeof versus.versusFailure>;

export type VersusAck<Data = object> = ({ ok: true } & Data) | VersusFailure;

type NoBody = Record<string, never>;
type Request<Body, Data = object> = { body: Body; data: Data };

export type VersusRequests = {
  "room:create": Request<NoBody, { roomCode: string }>;
  "room:join": Request<{ code: string }, { roomCode: string }>;
  "room:leave": Request<NoBody>;
  "room:kick": Request<{ playerId: number }>;
  "room:settings": Request<{ settings: Partial<VersusSettings> }>;
  "room:ready": Request<{ ready: boolean }>;
  "game:start": Request<{ force?: boolean }>;
  "game:resume": Request<NoBody>;
  "game:lobby": Request<NoBody>;
  "round:ready": Request<{ roundId: string }>;
  "guess:submit": Request<{ guess: string }, { correct: boolean }>;
  "chat:send": Request<{ text: string }>;
};

export type VersusSend = <E extends keyof VersusRequests>(
  event: E,
  body: VersusRequests[E]["body"],
) => Promise<VersusAck<VersusRequests[E]["data"]>>;

export type ServerToClientEvents = {
  "room:state": (update: VersusRoomUpdate) => void;
  "round:asset": (payload: VersusRoundAsset) => void;
  "round:stage": (payload: VersusRoundStage) => void;
  "room:removed": (payload: { reason: "kicked" | "closed" }) => void;
  "session:replaced": () => void;
};

export type ClientToServerEvents = {
  [E in keyof VersusRequests]: (
    body: VersusRequests[E]["body"],
    ack: (reply: VersusAck<VersusRequests[E]["data"]>) => void,
  ) => void;
};
