import * as Sentry from "@sentry/node";
import { runJob } from "../../../cron/scripts/utils/runJob";
import { prisma } from "../../../models/v2/prismaClient";

jest.mock("@sentry/node", () => ({
  captureException: jest.fn(),
  captureMessage: jest.fn(),
  close: jest.fn(() => Promise.resolve(true)),
}));
jest.mock("../../../models/v2/prismaClient", () => ({
  prisma: { $disconnect: jest.fn(() => Promise.resolve()) },
}));

const sentry = jest.mocked(Sentry);

describe("runJob", () => {
  const exitCode = process.exitCode;
  beforeEach(() => {
    jest.clearAllMocks();
    process.exitCode = undefined;
  });
  afterAll(() => {
    process.exitCode = exitCode;
  });

  it("reports nothing after a run without failures", async () => {
    await runJob("saveNewSkins", () => Promise.resolve(0));

    expect(process.exitCode).toBeUndefined();
    expect(sentry.captureException).not.toHaveBeenCalled();
    expect(sentry.captureMessage).not.toHaveBeenCalled();
    expect(prisma.$disconnect).toHaveBeenCalledTimes(1);
  });

  it("reports a job that threw", async () => {
    const err = new Error("DDragon is down");

    await runJob("saveNewSkins", () => Promise.reject(err));

    expect(process.exitCode).toBe(1);
    expect(sentry.captureException).toHaveBeenCalledWith(err, {
      tags: { job: "saveNewSkins" },
    });
  });

  it("reports a job that left something unsaved", async () => {
    await runJob("saveNewSkins", () => Promise.resolve(3));

    expect(process.exitCode).toBe(1);
    expect(sentry.captureMessage).toHaveBeenCalledWith(
      "saveNewSkins left something unsaved",
      { level: "error", tags: { job: "saveNewSkins" }, extra: { failures: 3 } },
    );
  });

  it("waits until the report is sent", async () => {
    await runJob("saveNewSkins", () => Promise.resolve(3));

    expect(sentry.close).toHaveBeenCalledTimes(1);
    expect(sentry.captureMessage.mock.invocationCallOrder[0]).toBeLessThan(
      sentry.close.mock.invocationCallOrder[0] ?? 0,
    );
  });
});
