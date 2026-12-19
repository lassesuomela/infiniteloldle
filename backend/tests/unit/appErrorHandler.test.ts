import request from "supertest";
import app from "../../app";
import { logger } from "../../configs/logger";

jest.mock("@sentry/node", () => ({
  init: jest.fn(),
  consoleLoggingIntegration: jest.fn(),
  pinoIntegration: jest.fn(),
  setupExpressErrorHandler: jest.fn(),
}));

jest.mock("../../controllers/statsController", () => ({
  GetAll: async (): Promise<void> => {
    throw new Error("boom");
  },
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
