import { type AxiosAdapter, type InternalAxiosRequestConfig } from "axios";
import { beforeEach, describe, expect, it } from "vitest";
import Config from "../configs/config";
import api from "./api";

const sent: InternalAxiosRequestConfig[] = [];

const adapter: AxiosAdapter = async (config) => {
  sent.push(config);
  return { data: {}, status: 200, statusText: "OK", headers: {}, config };
};

const authorization = (call = 0) => sent[call]?.headers.get("Authorization");

describe("api client", () => {
  beforeEach(() => {
    localStorage.clear();
    sent.length = 0;
    api.defaults.adapter = adapter;
  });

  it("resolves paths against the configured API URL", async () => {
    await api.get("/champions");

    expect(sent[0]?.baseURL).toBe(Config.url);
    expect(api.getUri({ url: "/champions" })).toBe(Config.url + "/champions");
  });

  it("sends the stored token as a bearer header", async () => {
    localStorage.setItem("token", "stored");

    await api.get("/user");

    expect(authorization()).toBe("Bearer stored");
  });

  it("sends no authorization header without a token", async () => {
    await api.get("/user");

    expect(sent).toHaveLength(1);
    expect(authorization()).toBeUndefined();
  });

  it("keeps a header the caller passed", async () => {
    localStorage.setItem("token", "stored");

    await api.get("/user", { headers: { authorization: "Bearer imported" } });

    expect(authorization()).toBe("Bearer imported");
  });

  it("reads the token when the request is made", async () => {
    localStorage.setItem("token", "first");
    const first = api.get("/user");
    localStorage.removeItem("token");
    await first;
    localStorage.setItem("token", "second");
    await api.get("/user");

    expect(authorization(0)).toBe("Bearer first");
    expect(authorization(1)).toBe("Bearer second");
  });
});
