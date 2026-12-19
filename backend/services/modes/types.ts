import type { Prisma, users } from "../../generated/prisma";

type NextTarget = {
  update: Prisma.usersUpdateInput;
  targetId: number;
  targetVariantId?: number;
};

// What a mode's solved list and target selection look like.
export type Progress = {
  gameType: string;
  countKey: (userId: number) => string;
  allIds: () => Promise<number[]>;
  solvedIds: (userId: number) => Promise<number[]>;
  markSolved: (
    userId: number,
    id: number,
    guessCount: number,
  ) => Promise<unknown>;
  clearSolved: (userId: number) => Promise<unknown>;
  prepareTarget: (id: number) => Promise<NextTarget>;
};

type Evaluation<Feedback> = {
  isCorrect: boolean;
  targetId: number;
  targetVariantId?: number;
  guessId: number;
  solvedId: number;
  log: Record<string, unknown>;
  // Called after the guess is recorded, before any progress is saved.
  feedback: () => Feedback;
};

export type GameMode<Feedback> = {
  progress: Progress;
  unknownGuessMessage: string;
  // Resolves to null when the user's target no longer exists. The returned
  // function resolves to null for an unknown name.
  loadRound: (
    user: users,
  ) => Promise<
    ((guess: string) => Promise<Evaluation<Feedback> | null>) | null
  >;
};
