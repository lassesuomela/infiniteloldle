import {
  createLogger,
  logger,
  resolveLogLevel,
  type LoggerEnv,
} from "../../configs/logger";

type Line = Record<string, unknown>;

function build(env: LoggerEnv): {
  log: ReturnType<typeof createLogger>;
  lines: string[];
  parsed: () => Line[];
} {
  const lines: string[] = [];
  const log = createLogger(env, { write: (line: string) => lines.push(line) });
  return {
    log,
    lines,
    parsed: () => lines.map((l) => JSON.parse(l) as Line),
  };
}

describe("resolveLogLevel", () => {
  it("uses a valid LOG_LEVEL over the NODE_ENV default", () => {
    expect(resolveLogLevel({ LOG_LEVEL: "warn", NODE_ENV: "dev" })).toBe(
      "warn",
    );
    expect(
      resolveLogLevel({ LOG_LEVEL: "trace", NODE_ENV: "production" }),
    ).toBe("trace");
  });

  it("accepts LOG_LEVEL case-insensitively and trimmed", () => {
    expect(
      resolveLogLevel({ LOG_LEVEL: "  DEBUG ", NODE_ENV: "production" }),
    ).toBe("debug");
  });

  it("accepts silent", () => {
    expect(resolveLogLevel({ LOG_LEVEL: "silent", NODE_ENV: "dev" })).toBe(
      "silent",
    );
  });

  it("defaults to debug for NODE_ENV dev and development", () => {
    expect(resolveLogLevel({ NODE_ENV: "dev" })).toBe("debug");
    expect(resolveLogLevel({ NODE_ENV: "development" })).toBe("debug");
  });

  it("defaults to silent for NODE_ENV test", () => {
    expect(resolveLogLevel({ NODE_ENV: "test" })).toBe("silent");
  });

  it("defaults to info when nothing is set", () => {
    expect(resolveLogLevel({})).toBe("info");
    expect(resolveLogLevel({ NODE_ENV: "production" })).toBe("info");
  });

  it("ignores an empty or whitespace LOG_LEVEL", () => {
    expect(resolveLogLevel({ LOG_LEVEL: "", NODE_ENV: "dev" })).toBe("debug");
    expect(resolveLogLevel({ LOG_LEVEL: "   " })).toBe("info");
  });

  it("ignores an invalid LOG_LEVEL and uses the NODE_ENV default", () => {
    expect(
      resolveLogLevel({ LOG_LEVEL: "verbose", NODE_ENV: "production" }),
    ).toBe("info");
    expect(resolveLogLevel({ LOG_LEVEL: "verbose", NODE_ENV: "dev" })).toBe(
      "debug",
    );
  });
});

describe("createLogger", () => {
  it("writes a JSON line with a level label, ISO time and msg", () => {
    const { log, parsed } = build({ LOG_LEVEL: "info" });
    log.info({ a: 1 }, "hello");
    const out = parsed();
    expect(out).toHaveLength(1);
    expect(out[0]?.["level"]).toBe("info");
    expect(out[0]?.["msg"]).toBe("hello");
    expect(out[0]?.["a"]).toBe(1);
    expect(out[0]?.["time"]).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    );
  });

  it("drops lines below its level", () => {
    const prod = build({ NODE_ENV: "production" });
    prod.log.debug("x");
    expect(prod.lines).toHaveLength(0);
    prod.log.info("y");
    expect(prod.lines).toHaveLength(1);

    const dev = build({ NODE_ENV: "dev" });
    dev.log.debug("x");
    expect(dev.lines).toHaveLength(1);
    expect(dev.parsed()[0]?.["level"]).toBe("debug");
  });

  it("lets LOG_LEVEL override the NODE_ENV default", () => {
    const { log, lines } = build({ NODE_ENV: "dev", LOG_LEVEL: "error" });
    log.debug("d");
    log.info("i");
    log.warn("w");
    expect(lines).toHaveLength(0);
    log.error("e");
    expect(lines).toHaveLength(1);
  });

  it("writes nothing at silent", () => {
    const { log, lines } = build({ NODE_ENV: "test" });
    log.fatal("x");
    log.error("y");
    expect(lines).toHaveLength(0);
  });

  it("serializes err with type, message and stack", () => {
    const { log, parsed } = build({ LOG_LEVEL: "error" });
    log.error({ err: new Error("boom") }, "failed");
    const err = parsed()[0]?.["err"] as Record<string, unknown>;
    expect(err["type"]).toBe("Error");
    expect(err["message"]).toBe("boom");
    expect(typeof err["stack"]).toBe("string");
  });

  it("redacts token and authorization fields", () => {
    const { log, lines, parsed } = build({ LOG_LEVEL: "info" });
    log.info(
      {
        token: "secret-token",
        nested: { token: "t2", authorization: "Bearer x" },
        authorization: "Bearer y",
      },
      "m",
    );
    const out = parsed()[0] as Line;
    const nested = out["nested"] as Record<string, unknown>;
    expect(out["token"]).toBe("[Redacted]");
    expect(out["authorization"]).toBe("[Redacted]");
    expect(nested["token"]).toBe("[Redacted]");
    expect(nested["authorization"]).toBe("[Redacted]");
    expect(lines[0]).not.toContain("secret-token");
    expect(lines[0]).not.toContain("Bearer");
  });

  it("redacts the command arguments of a logged ioredis error", () => {
    const { log, lines, parsed } = build({ LOG_LEVEL: "info" });
    const err = Object.assign(
      new Error("Command aborted due to connection close"),
      {
        command: { name: "sadd", args: ["stats:tokens", "secret-sadd-token"] },
      },
    );

    log.error({ err }, "m");

    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("secret-sadd-token");
    const logged = parsed()[0]?.["err"] as Record<string, unknown>;
    expect(logged["message"]).toBe("Command aborted due to connection close");
    expect(logged["command"]).toEqual(
      expect.objectContaining({ name: "sadd" }),
    );
  });

  it("redacts the interpolated SQL of a logged mysql2 error", () => {
    const { log, lines, parsed } = build({ LOG_LEVEL: "info" });
    const err = Object.assign(new Error("Lock wait timeout exceeded"), {
      code: "ER_LOCK_WAIT_TIMEOUT",
      sql: "DELETE FROM users WHERE token = 'secret-sql-token'",
    });

    log.error({ err }, "m");

    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("secret-sql-token");
    const logged = parsed()[0]?.["err"] as Record<string, unknown>;
    expect(logged["code"]).toBe("ER_LOCK_WAIT_TIMEOUT");
    expect(logged["message"]).toBe("Lock wait timeout exceeded");
    expect(err.sql).toBe("DELETE FROM users WHERE token = 'secret-sql-token'");
  });

  it("warns once about an invalid LOG_LEVEL", () => {
    const { log, lines, parsed } = build({
      LOG_LEVEL: "Verbose",
      NODE_ENV: "production",
    });
    expect(lines).toHaveLength(1);
    const first = parsed()[0] as Line;
    expect(first["level"]).toBe("warn");
    expect(first["msg"]).toBe("Ignoring invalid LOG_LEVEL");
    expect(first["logLevel"]).toBe("Verbose");
    log.debug("d");
    expect(lines).toHaveLength(1);
    log.info("i");
    expect(lines).toHaveLength(2);
  });

  it("writes nothing for an invalid LOG_LEVEL when the fallback is silent", () => {
    const { log, lines } = build({ LOG_LEVEL: "verbose", NODE_ENV: "test" });
    expect(lines).toHaveLength(0);
    expect(log.level).toBe("silent");
  });

  it("does not warn for a valid or unset LOG_LEVEL", () => {
    expect(build({ LOG_LEVEL: "info" }).lines).toHaveLength(0);
    expect(build({ NODE_ENV: "production" }).lines).toHaveLength(0);
  });

  it("does not warn for an empty or whitespace-only LOG_LEVEL", () => {
    for (const value of ["", "   "]) {
      const { log, lines } = build({
        LOG_LEVEL: value,
        NODE_ENV: "production",
      });
      expect(lines).toHaveLength(0);
      expect(log.level).toBe("info");
    }
  });
});

describe("logger singleton", () => {
  it("uses the level resolved from process.env", () => {
    expect(logger.level).toBe(resolveLogLevel(process.env));
  });
});
