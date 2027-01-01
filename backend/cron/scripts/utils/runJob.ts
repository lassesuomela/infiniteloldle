import * as Sentry from "@sentry/node";
import { logger } from "../../../configs/logger";
import { prisma } from "../../../models/v2/prismaClient";

const SENTRY_TIMEOUT_MS = 5000;

/**
 * Runs an import and exits with 1 if it threw or left something unsaved. Both
 * become Sentry issues when the entry point has imported `instrument`.
 */
export async function runJob(
  job: string,
  run: () => Promise<number>,
): Promise<void> {
  try {
    const failures = await run();
    if (failures > 0) {
      process.exitCode = 1;
      logger.error({ job, failures }, "Job left something unsaved");
      Sentry.captureMessage(`${job} left something unsaved`, {
        level: "error",
        tags: { job },
        extra: { failures },
      });
    } else {
      logger.info({ job }, "Job finished");
    }
  } catch (err) {
    process.exitCode = 1;
    logger.error({ err, job }, "Job failed");
    Sentry.captureException(err, { tags: { job } });
  } finally {
    await prisma.$disconnect();
    await Sentry.close(SENTRY_TIMEOUT_MS);
  }
}
