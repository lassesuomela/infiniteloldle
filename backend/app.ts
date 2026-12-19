import "./instrument";
import * as Sentry from "@sentry/node";
import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import schedule from "node-schedule";
import { logger } from "./configs/logger";
import ipParser from "./middleware/ipParser";
import token from "./middleware/token";
import * as requestTracker from "./middleware/requestTracker";
import * as waf from "./middleware/waf";
import * as gameTracking from "./models/v2/gameTracking";
import userRoutes from "./routes/userRoutes";
import createUserRoutes from "./routes/createUserRoutes";
import gameRoutes from "./routes/gameRoutes";
import guessRoutes from "./routes/guessRoutes";
import scoreboardRoutes from "./routes/scoreboardRoutes";
import statsRoutes from "./routes/statsRoutes";
import docsRouter from "./openapi/docsRouter";

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 900,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(req.clientIp ?? "", 56),
});

schedule.scheduleJob("55 23 * * *", () => {
  void requestTracker.saveStats();
});

schedule.scheduleJob("0 0 * * *", async () => {
  try {
    await gameTracking.markAbandonedRounds();
  } catch (error) {
    logger.error({ err: error }, "Failed to mark abandoned rounds");
  }
});

const app = express();

app.set("trust proxy", 1);

app.use(ipParser);
app.use(limiter);

app.use(cors());
app.use(helmet());
app.use(express.json());
app.use(
  morgan(
    ':remote-addr - [:date[clf]] ":method :url HTTP/:http-version" :status :res[content-length] ":referrer" ":user-agent" :response-time ms',
  ),
);

app.use(waf.checkRequest);
app.use(requestTracker.trackRequests);

app.use("/api", createUserRoutes);
app.use("/api", scoreboardRoutes);
app.use("/api", gameRoutes);
app.use("/api", statsRoutes);

// Opt-in, so a production server with an unset or unexpected NODE_ENV never exposes the docs.
if (["dev", "development"].includes(process.env["NODE_ENV"] ?? "")) {
  app.use("/api-docs", docsRouter);
}

app.use(token);
app.use(requestTracker.trackDAU);

app.use("/api", userRoutes);
app.use("/api", guessRoutes);

Sentry.setupExpressErrorHandler(app);

const onError: ErrorRequestHandler = (err, req, res, _next) => {
  logger.error(
    { err, method: req.method, path: req.path },
    "Unhandled request error",
  );
  res.status(500).json({ status: "error", message: "Internal server error" });
};
app.use(onError);

export default app;
