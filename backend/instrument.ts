import "dotenv/config";
import * as Sentry from "@sentry/node";

Sentry.init({
  dsn: process.env["SENTRY_DSN"],
  sendDefaultPii: false,
  enableLogs: true,
  tracesSampleRate: 0.3,
  integrations: [
    Sentry.consoleLoggingIntegration({ levels: ["log", "warn", "error"] }),
    Sentry.pinoIntegration({
      log: { levels: ["info", "warn", "error", "fatal"] },
    }),
  ],
});
