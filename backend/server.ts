import app from "./app";
import { prisma } from "./models/v2/prismaClient";
import { logger } from "./configs/logger";
const port = Number(process.env["DOCKER_APP_PORT"]) || 8081;

// start the server and bind to all interfaces
app.listen(port, "0.0.0.0", (err?: Error) => {
  // Express 5 passes listen failures (EADDRINUSE, EACCES) to this callback instead of throwing
  if (err) {
    logger.fatal({ err }, "Server failed to listen");
    process.exit(1);
  }
  logger.info({ port }, "Server listening");
});

// handle ctrl + c
process.on("SIGINT", function () {
  logger.info("Caught interrupt signal");
  void prisma.$disconnect().finally(() => {
    logger.info("Closed all database connections");
    process.exit();
  });
});
