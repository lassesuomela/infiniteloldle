import type { Prisma, users } from "../../generated/prisma";
import type { Db } from "../../models/v2/prismaClient";

export type NextTarget = {
  update: Prisma.usersUpdateInput;
  targetId: number;
  targetVariantId?: number;
};

// What a mode's solved list and target selection look like.
export type Progress = {
  gameType: string;
  countKey: (userId: number) => string;
  // Identifies the target the user is guessing, variant included.
  currentTarget: (user: users) => number | null;
  allIds: () => Promise<number[]>;
  solvedIds: (userId: number) => Promise<number[]>;
  markSolved: (
    userId: number,
    id: number,
    guessCount: number,
    db?: Db,
  ) => Promise<unknown>;
  clearSolved: (userId: number, db?: Db) => Promise<unknown>;
  prepareTarget: (id: number) => Promise<NextTarget>;
};

// The source picture of a versus round, before versus/assets.ts prepares it.
// `name` says which picture it is, so it must stay on the server.
export type RoundAsset =
  | { kind: "none" }
  | { kind: "image"; name: string; read: () => Promise<Buffer> };

export type TargetAnswer = {
  name: string;
  // Names the answer's sprite on the client.
  key: string;
  title: string | null;
  // The round's own picture, as it is in the client's static folder for the
  // mode. A versus room alters the picture it sends, so the result shows this.
  image?: string;
};

// Changes to how a guess is described that a versus room can switch on.
export type GuessRules = { simpleResource?: boolean };

export type LoadedTarget<Feedback> = {
  answer: TargetAnswer;
  asset: () => Promise<RoundAsset>;
  // Resolves to null for an unknown name.
  evaluate: (
    guess: string,
    rules?: GuessRules,
  ) => Promise<Evaluation<Feedback> | null>;
};

export type Evaluation<Feedback> = {
  isCorrect: boolean;
  targetId: number;
  targetVariantId?: number;
  guessId: number;
  solvedId: number;
  log: Record<string, unknown>;
  // Throws when the guess or the target lacks data, so call it before saving anything.
  feedback: () => Feedback;
};

export type GameMode<Feedback> = {
  progress: Progress;
  unknownGuessMessage: string;
  // `ref` is a `Progress.prepareTarget` variant id, or target id without variants.
  loadTarget: (ref: number) => Promise<LoadedTarget<Feedback> | null>;
  // Resolves to null when the user's target no longer exists. The returned
  // function resolves to null for an unknown name.
  loadRound: (
    user: users,
  ) => Promise<
    ((guess: string) => Promise<Evaluation<Feedback> | null>) | null
  >;
};
