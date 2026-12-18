import pino from "pino";

export type LogLevel =
  | "trace"
  | "debug"
  | "info"
  | "warn"
  | "error"
  | "fatal"
  | "silent";

export type LoggerEnv = {
  LOG_LEVEL?: string | undefined;
  NODE_ENV?: string | undefined;
};

const LOG_LEVELS: readonly LogLevel[] = [
  "trace",
  "debug",
  "info",
  "warn",
  "error",
  "fatal",
  "silent",
];

function parseLogLevel(raw: string | undefined): LogLevel | undefined {
  const value = raw?.trim().toLowerCase();
  return LOG_LEVELS.find((level) => level === value);
}

function isDev(nodeEnv: string | undefined): boolean {
  return nodeEnv === "dev" || nodeEnv === "development";
}

function defaultLevel(nodeEnv: string | undefined): LogLevel {
  if (isDev(nodeEnv)) return "debug";
  if (nodeEnv === "test") return "silent";
  return "info";
}

export function resolveLogLevel(env: LoggerEnv): LogLevel {
  return parseLogLevel(env.LOG_LEVEL) ?? defaultLevel(env.NODE_ENV);
}

export function createLogger(
  env: LoggerEnv,
  destination?: pino.DestinationStream,
): pino.Logger {
  const options: pino.LoggerOptions = {
    level: resolveLogLevel(env),
    formatters: { level: (label) => ({ level: label }) },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: [
        "token",
        "*.token",
        "authorization",
        "*.authorization",
        "err.command.args",
        "err.sql",
      ],
      censor: "[Redacted]",
    },
  };
  if (!destination && isDev(env.NODE_ENV)) {
    options.transport = {
      target: "pino-pretty",
      options: { colorize: true, translateTime: "SYS:HH:MM:ss.l" },
    };
    delete options.formatters;
    delete options.timestamp;
  }
  const instance = destination ? pino(options, destination) : pino(options);

  const rawLevel = env.LOG_LEVEL;
  const isBlank = rawLevel === undefined || rawLevel.trim() === "";
  if (!isBlank && parseLogLevel(rawLevel) === undefined) {
    instance.warn({ logLevel: rawLevel }, "Ignoring invalid LOG_LEVEL");
  }
  return instance;
}

export const logger = createLogger(process.env);
