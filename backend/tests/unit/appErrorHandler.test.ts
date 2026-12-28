import request from "supertest";
import app from "../../app";
import { logger } from "../../configs/logger";
import { errorHandler } from "../../middleware/errorHandler";
import { GameError, NotFoundError } from "../../services/errors";

jest.mock("@sentry/node", () => ({
  init: jest.fn(),
  consoleLoggingIntegration: jest.fn(),
  pinoIntegration: jest.fn(),
  setupExpressErrorHandler: jest.fn(),
}));

jest.mock("../../controllers/statsController", () => ({
  getStatistics: async (): Promise<void> => {
    throw new Error("boom");
  },
  getVersusStatistics: async (): Promise<void> => {},
}));

describe("app error handler", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("answers 500 Internal server error when a route handler rejects", async () => {
    const res = await request(app).get("/api/stats");

    expect(res.status).toBe(500);
    expect(res.headers["content-type"]).toMatch(/^application\/json/);
    expect(res.body).toEqual({
      status: "error",
      message: "Internal server error",
    });
  });

  it("logs the rejected error at error with method and path before answering 500", async () => {
    const errorSpy = jest
      .spyOn(logger, "error")
      .mockImplementation(() => undefined);

    const res = await request(app).get("/api/stats");

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: expect.objectContaining({ message: "boom" }),
        method: "GET",
        path: "/api/stats",
      }),
      expect.any(String),
    );
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      status: "error",
      message: "Internal server error",
    });
  });
});

describe("errorHandler", () => {
  const handle = (err: Error) => {
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const error = jest
      .spyOn(logger, "error")
      .mockImplementation(() => undefined);
    errorHandler(err, {} as never, res as never, jest.fn());
    return { res, error };
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    [new GameError("No item with that name"), 200],
    [new NotFoundError("File not found"), 404],
  ])("answers %s with its status without logging", (err, status) => {
    const { res, error } = handle(err);

    expect(res.status).toHaveBeenCalledWith(status);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: err.message,
    });
    expect(error).not.toHaveBeenCalled();
  });
});
