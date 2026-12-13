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

type LogMethod = (...args: unknown[]) => void;

export interface Logger {
  level: string;
  trace: LogMethod;
  debug: LogMethod;
  info: LogMethod;
  warn: LogMethod;
  error: LogMethod;
  fatal: LogMethod;
}

export interface LogDestination {
  write(line: string): void;
}

export function resolveLogLevel(_env: LoggerEnv): LogLevel {
  throw new Error("not implemented");
}

export function createLogger(
  _env: LoggerEnv,
  _destination?: LogDestination,
): Logger {
  throw new Error("not implemented");
}

const noop: LogMethod = () => undefined;

export const logger: Logger = {
  level: "info",
  trace: noop,
  debug: noop,
  info: noop,
  warn: noop,
  error: noop,
  fatal: noop,
};
