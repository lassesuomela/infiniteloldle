import { AxiosError, type AxiosAdapter } from "axios";
import { toast } from "react-toastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import api from "./api";
import setupAxiosInterceptors from "./axiosInterceptor";

const failWith =
  (status: number): AxiosAdapter =>
  async (config) => {
    throw new AxiosError("failed", undefined, config, null, {
      data: {},
      status,
      statusText: "",
      headers: {},
      config,
    });
  };

describe("rate limit interceptor", () => {
  let eject: () => void;

  beforeEach(() => {
    vi.spyOn(toast, "error").mockImplementation(() => 1);
    eject = setupAxiosInterceptors();
  });

  afterEach(() => {
    eject();
    vi.restoreAllMocks();
  });

  it("shows a toast for a 429 from the shared client", async () => {
    await expect(
      api.get("/champions", { adapter: failWith(429) }),
    ).rejects.toThrow("failed");

    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it("shows no toast for other errors", async () => {
    await expect(
      api.get("/champions", { adapter: failWith(401) }),
    ).rejects.toThrow("failed");

    expect(toast.error).not.toHaveBeenCalled();
  });

  it("shows no toast after being ejected", async () => {
    eject();

    await expect(
      api.get("/champions", { adapter: failWith(429) }),
    ).rejects.toThrow("failed");

    expect(toast.error).not.toHaveBeenCalled();
  });
});
