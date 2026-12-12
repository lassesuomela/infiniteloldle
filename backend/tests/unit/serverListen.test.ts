type ListenCallback = (err?: Error) => void;

const loadServer = async (listenError?: Error): Promise<void> => {
  await jest.isolateModulesAsync(async () => {
    jest.doMock("../../app", () => ({
      listen: (...args: unknown[]): void => {
        const callback = args[args.length - 1] as ListenCallback;
        callback(listenError);
      },
    }));
    jest.doMock("../../configs/db", () => ({ end: jest.fn() }));
    await import("../../server");
  });
};

describe("server startup", () => {
  let exitSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;
  let logSpy: jest.SpyInstance;
  let sigintListeners: NodeJS.SignalsListener[];

  beforeEach(() => {
    sigintListeners = process.listeners("SIGINT");
    exitSpy = jest
      .spyOn(process, "exit")
      .mockImplementation((() => undefined) as unknown as typeof process.exit);
    errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(() => {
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
});
