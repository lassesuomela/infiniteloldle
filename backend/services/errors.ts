import type { VersusErrorCode } from "../types/versus";

export class AppError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

// An expected game outcome. The frontend reads these from a 200 response.
export class GameError extends AppError {
  constructor(message: string) {
    super(message, 200);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(message, 404);
  }
}

// A rejected versus action. The socket layer sends `code` back in the ack.
export class VersusError extends Error {
  constructor(
    readonly code: VersusErrorCode,
    readonly details?: { players: number; maxPlayers: number },
  ) {
    super(code);
    this.name = new.target.name;
  }
}
