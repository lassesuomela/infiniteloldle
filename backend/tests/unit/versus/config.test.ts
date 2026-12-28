import { readVersusConfig } from "../../../configs/versus";

describe("versus config", () => {
  it("has no extra origin unless one is set", () => {
    expect(readVersusConfig({}).corsOrigin).toBeUndefined();
    expect(
      readVersusConfig({ SOCKET_CORS_ORIGIN: "" }).corsOrigin,
    ).toBeUndefined();
  });

  it("reads the allowed origin", () => {
    expect(
      readVersusConfig({ SOCKET_CORS_ORIGIN: "http://localhost:5173" })
        .corsOrigin,
    ).toBe("http://localhost:5173");
  });

  it("stores no pictures unless a folder is set", () => {
    expect(readVersusConfig({}).pictureDir).toBeUndefined();
    expect(readVersusConfig({ PICTURE_CACHE_DIR: "" }).pictureDir).toBe(
      undefined,
    );
    expect(
      readVersusConfig({ PICTURE_CACHE_DIR: "/pictures" }).pictureDir,
    ).toBe("/pictures");
  });

  it("refreshes pictures at 3 unless another hour is set", () => {
    expect(readVersusConfig({}).pictureRefreshHour).toBe(3);
    expect(
      readVersusConfig({ PICTURE_REFRESH_HOUR: "" }).pictureRefreshHour,
    ).toBe(3);
    expect(
      readVersusConfig({ PICTURE_REFRESH_HOUR: "0" }).pictureRefreshHour,
    ).toBe(0);
    expect(() => readVersusConfig({ PICTURE_REFRESH_HOUR: "24" })).toThrow();
  });

  it("refuses a value that isn't a URL", () => {
    expect(() => readVersusConfig({ SOCKET_CORS_ORIGIN: "*" })).toThrow();
  });
});
