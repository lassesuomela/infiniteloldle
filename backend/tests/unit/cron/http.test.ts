import axios, { AxiosError, type AxiosStatic } from "axios";
import { z } from "zod";
import { getBuffer, getJson } from "../../../cron/scripts/utils/http";

jest.mock("axios", () => {
  const actual = jest.requireActual<{ default: AxiosStatic }>("axios");
  return {
    __esModule: true,
    ...actual,
    default: { get: jest.fn(), isAxiosError: actual.default.isAxiosError },
  };
});
jest.mock("node:timers/promises", () => ({
  setTimeout: jest.fn(() => Promise.resolve()),
}));

const get = jest.mocked(axios.get);

const failure = (status?: number) =>
  Object.assign(new AxiosError(`status ${status}`), {
    response: status === undefined ? undefined : { status },
  });

const schema = z.object({ name: z.string() });

describe("cron http", () => {
  beforeEach(() => get.mockReset());

  it("returns the validated body and sets a timeout", async () => {
    get.mockResolvedValue({ data: { name: "Ahri", extra: 1 } });

    await expect(getJson("https://x/a.json", schema)).resolves.toEqual({
      name: "Ahri",
    });
    expect(get.mock.calls[0]?.[1]?.timeout).toBeGreaterThan(0);
  });

  it("names the url when the body has the wrong shape", async () => {
    get.mockResolvedValue({ data: { title: "Ahri" } });

    await expect(getJson("https://x/a.json", schema)).rejects.toThrow(
      "https://x/a.json",
    );
    expect(get).toHaveBeenCalledTimes(1);
  });

  it.each([undefined, 429, 503])("retries after %s", async (status) => {
    get
      .mockRejectedValueOnce(failure(status))
      .mockResolvedValue({ data: { name: "Ahri" } });

    await expect(getJson("https://x/a.json", schema)).resolves.toEqual({
      name: "Ahri",
    });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("gives up after three attempts", async () => {
    get.mockRejectedValue(failure(500));

    await expect(getBuffer("https://x/a.png")).rejects.toThrow("status 500");
    expect(get).toHaveBeenCalledTimes(3);
  });

  it("does not retry a missing file", async () => {
    get.mockRejectedValue(failure(403));

    await expect(getBuffer("https://x/a.png")).rejects.toThrow("status 403");
    expect(get).toHaveBeenCalledTimes(1);
  });
});
