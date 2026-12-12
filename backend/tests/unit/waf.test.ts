import type { NextFunction, Request, Response } from "express";
import { checkRequest } from "../../middleware/waf";

const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const run = (ua: string) => {
  const status = jest.fn();
  const res = { status };
  status.mockReturnValue(res);
  const next = jest.fn();
  const req = { get: jest.fn().mockReturnValue(ua) };
  checkRequest(
    req as unknown as Request,
    res as unknown as Response,
    next as unknown as NextFunction,
  );
  return { status, next };
};

describe("waf checkRequest in production", () => {
  const originalEnv = process.env["NODE_ENV"];

  beforeEach(() => {
    process.env["NODE_ENV"] = "production";
  });

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env["NODE_ENV"];
    } else {
      process.env["NODE_ENV"] = originalEnv;
    }
  });

  it("lets a Chrome desktop user agent through", () => {
    const { status, next } = run(CHROME_UA);

    expect(next).toHaveBeenCalledTimes(1);
    expect(status).not.toHaveBeenCalled();
  });

  it("blocks curl with 444", () => {
    const { status, next } = run("curl/8.0");

    expect(status).toHaveBeenCalledWith(444);
    expect(next).not.toHaveBeenCalled();
  });

  it("blocks a user agent with no recognised browser with 444", () => {
    const { status, next } = run("SomethingUnknown/1.0");

    expect(status).toHaveBeenCalledWith(444);
    expect(next).not.toHaveBeenCalled();
  });

  it("lets Googlebot through", () => {
    const { status, next } = run("Googlebot/2.1");

    expect(next).toHaveBeenCalledTimes(1);
    expect(status).not.toHaveBeenCalled();
  });
});
