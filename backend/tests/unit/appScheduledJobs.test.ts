import schedule from "node-schedule";
import "../../app";
import { logger } from "../../configs/logger";
import * as gameTracking from "../../models/v2/gameTracking";

jest.mock("../../models/v2/gameTracking");
jest.mock("@sentry/node", () => ({
  init: jest.fn(),
  consoleLoggingIntegration: jest.fn(),
  pinoIntegration: jest.fn(),
  setupExpressErrorHandler: jest.fn(),
}));

const mockedTracking = jest.mocked(gameTracking);

describe("app scheduled jobs", () => {
  let midnightJob: () => Promise<void>;
  let errorSpy: jest.SpyInstance;
  let consoleSpy: jest.SpyInstance;

  beforeAll(() => {
    const call = jest
      .mocked(schedule.scheduleJob)
      .mock.calls.find((args) => args[0] === "0 0 * * *");
    expect(call).toBeDefined();
    midnightJob = call?.[1] as () => Promise<void>;
  });

  beforeEach(() => {
    errorSpy = jest.spyOn(logger, "error").mockImplementation(() => undefined);
    consoleSpy = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    errorSpy.mockRestore();
    consoleSpy.mockRestore();
  });

  it("logs a markAbandonedRounds failure at error", async () => {
    const err = new Error("db down");
    mockedTracking.markAbandonedRounds.mockRejectedValueOnce(err);

    await expect(midnightJob()).resolves.toBeUndefined();

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err }),
      expect.any(String),
    );
    expect(consoleSpy).not.toHaveBeenCalled();
  });

  it("does not log when markAbandonedRounds succeeds", async () => {
    mockedTracking.markAbandonedRounds.mockResolvedValueOnce(
      undefined as never,
    );

    await midnightJob();

    expect(errorSpy).not.toHaveBeenCalled();
  });
});
