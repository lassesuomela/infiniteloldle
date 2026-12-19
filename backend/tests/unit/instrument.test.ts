import type { Express } from "express";

interface SentryInitOptions {
  dsn?: string;
  sendDefaultPii?: boolean;
  enableLogs?: boolean;
  tracesSampleRate?: number;
  integrations?: unknown[];
}

const exampleDsn = "https://examplePublicKey@o0.ingest.example.invalid/0";
process.env["SENTRY_DSN"] = exampleDsn;

const mockCallOrder: string[] = [];
const mockInit = jest.fn((_options: SentryInitOptions): void => {
  mockCallOrder.push("sentry.init");
});
const mockConsoleLoggingIntegration = jest.fn(
  (options: { levels: string[] }) => ({ name: "ConsoleLogs", options }),
);
const mockPinoIntegration = jest.fn((options: unknown) => ({
  name: "Pino",
  options,
}));
const mockSetupExpressErrorHandler = jest.fn(
  (_app: Express): void => undefined,
);

jest.mock("@sentry/node", () => ({
  init: mockInit,
  consoleLoggingIntegration: mockConsoleLoggingIntegration,
  pinoIntegration: mockPinoIntegration,
  setupExpressErrorHandler: mockSetupExpressErrorHandler,
}));

jest.mock("express", () => {
  mockCallOrder.push("express");
  return jest.requireActual("express");
});

describe("Sentry instrumentation", () => {
  let app: Express | undefined;

  beforeAll(async () => {
    const loaded = await import("../../app");
    app = loaded.default;
  }, 60000);

  it("initialises Sentry before Express is first loaded", () => {
    expect(mockCallOrder.slice(0, 2)).toEqual(["sentry.init", "express"]);
  });

  it("passes SENTRY_DSN from the environment to Sentry.init", () => {
    expect(mockInit).toHaveBeenCalledTimes(1);
    expect(mockInit.mock.calls[0]?.[0].dsn).toBe(exampleDsn);
  });

  it("keeps the other Sentry.init options", () => {
    expect(mockInit.mock.calls[0]?.[0]).toMatchObject({
      sendDefaultPii: false,
      enableLogs: true,
      tracesSampleRate: 0.3,
    });
    expect(mockConsoleLoggingIntegration).toHaveBeenCalledWith({
      levels: ["log", "warn", "error"],
    });
    expect(mockInit.mock.calls[0]?.[0].integrations).toHaveLength(2);
    expect(mockInit.mock.calls[0]?.[0].integrations).toEqual([
      mockConsoleLoggingIntegration.mock.results[0]?.value,
      mockPinoIntegration.mock.results[0]?.value,
    ]);
  });

  it("sends info and higher pino logs to Sentry Logs", () => {
    expect(mockPinoIntegration).toHaveBeenCalledTimes(1);
    expect(mockPinoIntegration).toHaveBeenCalledWith({
      log: { levels: ["info", "warn", "error", "fatal"] },
    });
  });

  it("default-exports the Express app and registers the Sentry error handler on it", () => {
    expect(typeof app).toBe("function");
    expect(typeof app?.listen).toBe("function");
    expect(mockSetupExpressErrorHandler).toHaveBeenCalledTimes(1);
    expect(mockSetupExpressErrorHandler).toHaveBeenCalledWith(app);
  });
});
