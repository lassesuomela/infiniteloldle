import app from "./app";
import { prisma } from "./models/v2/prismaClient";
import { logger } from "./configs/logger";
import { readVersusConfig } from "./configs/versus";
import { attachVersus } from "./sockets/versus";
const port = Number(process.env["DOCKER_APP_PORT"]) || 8081;

// start the server and bind to all interfaces
const server = app.listen(port, "0.0.0.0", (err?: Error) => {
  // Express 5 passes listen failures (EADDRINUSE, EACCES) to this callback instead of throwing
  if (err) {
    logger.fatal({ err }, "Server failed to listen");
    process.exit(1);
  }
  logger.info({ port }, "Server listening");
});
const versus = attachVersus(server, readVersusConfig(process.env));

// Docker kills the container 10 s after SIGTERM, and a Redis that is down would
// keep the save waiting forever.
const SHUTDOWN_LIMIT_MS = 5000;
let isShuttingDown = false;

function shutDown(signal: NodeJS.Signals): void {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info({ signal }, "Shutting down");
  setTimeout(() => {
    logger.error("Shutdown took too long, exiting");
    process.exit(1);
  }, SHUTDOWN_LIMIT_MS);
  versus
    .suspend()
    .catch((err: unknown) => {
      logger.error({ err }, "Failed to save versus games");
    })
    .then(() => prisma.$disconnect())
    .catch((err: unknown) => {
      logger.error({ err }, "Failed to close database connections");
    })
    .finally(() => process.exit());
}

process.on("SIGINT", shutDown);
process.on("SIGTERM", shutDown);
