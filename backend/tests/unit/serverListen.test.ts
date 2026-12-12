type ListenCallback = (err?: Error) => void;

const loadServer = async (listenError?: Error): Promise<unknown[]> => {
  const listenArgs: unknown[] = [];
  await jest.isolateModulesAsync(async () => {
    jest.doMock("../../app", () => ({
      listen: (...args: unknown[]): void => {
        listenArgs.push(...args);
        const callback = args[args.length - 1] as ListenCallback;
        callback(listenError);
      },
    }));
    jest.doMock("../../configs/db", () => ({ end: jest.fn() }));
    await import("../../server");
  });
  return listenArgs;
};

describe("server startup", () => {
  let exitSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;
  let logSpy: jest.SpyInstance;
  let sigintListeners: NodeJS.SignalsListener[];
  let originalPort: string | undefined;

  beforeEach(() => {
    originalPort = process.env["DOCKER_APP_PORT"];
    sigintListeners = process.listeners("SIGINT");
    exitSpy = jest
      .spyOn(process, "exit")
      .mockImplementation((() => undefined) as unknown as typeof process.exit);
    errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(() => {
    if (originalPort === undefined) {
      delete process.env["DOCKER_APP_PORT"];
    } else {
      process.env["DOCKER_APP_PORT"] = originalPort;
    }
    process
      .listeners("SIGINT")
      .filter((l) => !sigintListeners.includes(l))
      .forEach((l) => process.removeListener("SIGINT", l));
    jest.restoreAllMocks();
    jest.dontMock("../../app");
    jest.dontMock("../../configs/db");
  });

  it("exits with code 1 and does not log Listening when listen fails", async () => {
    const err = new Error("EADDRINUSE");
    await loadServer(err);

    expect(errorSpy).toHaveBeenCalledWith(err);
    expect(exitSpy).toHaveBeenCalledWith(1);
    const logged = logSpy.mock.calls.map((c) => String(c[0]));
    expect(logged.some((m) => m.includes("Listening at"))).toBe(false);
  });

  it("logs Listening and does not exit when listen succeeds", async () => {
    await loadServer();

    expect(exitSpy).not.toHaveBeenCalled();
    const logged = logSpy.mock.calls.map((c) => String(c[0]));
    expect(logged.some((m) => m.includes("Listening at"))).toBe(true);
  });

  it("listens on DOCKER_APP_PORT as a number on all interfaces", async () => {
    process.env["DOCKER_APP_PORT"] = "8080";

    const listenArgs = await loadServer();

    expect(listenArgs[0]).toBe(8080);
    expect(listenArgs[1]).toBe("0.0.0.0");
  });

  it("falls back to port 8081 when DOCKER_APP_PORT is not set", async () => {
    delete process.env["DOCKER_APP_PORT"];

    const listenArgs = await loadServer();

    expect(listenArgs[0]).toBe(8081);
    expect(listenArgs[1]).toBe("0.0.0.0");
  });
});
