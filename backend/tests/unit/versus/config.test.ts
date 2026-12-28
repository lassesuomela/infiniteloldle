import { readVersusConfig } from "../../../configs/versus";

describe("versus config", () => {
  it("has no extra origin unless one is set", () => {
    expect(readVersusConfig({})).toEqual({ corsOrigin: undefined });
    expect(readVersusConfig({ SOCKET_CORS_ORIGIN: "" })).toEqual({
      corsOrigin: undefined,
    });
  });

  it("reads the allowed origin", () => {
    expect(
      readVersusConfig({ SOCKET_CORS_ORIGIN: "http://localhost:5173" }),
    ).toEqual({ corsOrigin: "http://localhost:5173" });
  });

  it("refuses a value that isn't a URL", () => {
    expect(() => readVersusConfig({ SOCKET_CORS_ORIGIN: "*" })).toThrow();
  });
});
