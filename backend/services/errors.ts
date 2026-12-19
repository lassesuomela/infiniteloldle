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
