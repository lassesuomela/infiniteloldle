import { logger } from "../../../configs/logger";
import { prisma } from "../../../models/v2/prismaClient";

/** Runs an import and exits with 1 if it threw or left something unsaved. */
export async function runJob(
  job: string,
  run: () => Promise<number>,
): Promise<void> {
  try {
    const failures = await run();
    if (failures > 0) process.exitCode = 1;
    logger[failures > 0 ? "error" : "info"]({ job, failures }, "Job finished");
  } catch (err) {
    process.exitCode = 1;
    logger.error({ err, job }, "Job failed");
  } finally {
    await prisma.$disconnect();
  }
}
