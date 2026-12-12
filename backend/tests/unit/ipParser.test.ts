import type { NextFunction, Request, Response } from "express";
import ipParser from "../../middleware/ipParser";

interface FakeRequest {
  headers: Record<string, string | string[]>;
  ip: string;
  clientIp?: string;
}

describe("ipParser middleware", () => {
  it("uses req.ip when no X-Real-IP value is present", () => {
    const req: FakeRequest = { headers: {}, ip: "203.0.113.7" };
    const res = {};
    const next = jest.fn();

    ipParser(
      req as unknown as Request,
      res as unknown as Response,
      next as unknown as NextFunction,
    );

    expect(req.clientIp).toBe("203.0.113.7");
    expect(next).toHaveBeenCalledTimes(1);
  });

  const run = (req: FakeRequest): void => {
    ipParser(
      req as unknown as Request,
      {} as unknown as Response,
      jest.fn() as unknown as NextFunction,
    );
  };

  it("uses a single X-Real-IP string value as clientIp", () => {
    const req: FakeRequest = {
      headers: { "X-Real-IP": "198.51.100.4" },
      ip: "203.0.113.7",
    };

    run(req);

    expect(req.clientIp).toBe("198.51.100.4");
  });

  it("falls back to req.ip when X-Real-IP is an array", () => {
    const req: FakeRequest = {
      headers: { "X-Real-IP": ["198.51.100.4", "198.51.100.5"] },
      ip: "203.0.113.7",
    };

    run(req);

    expect(req.clientIp).toBe("203.0.113.7");
  });
});
