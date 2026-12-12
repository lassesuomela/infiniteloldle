import type { NextFunction, Request, Response } from "express";
import ipParser from "../../middleware/ipParser";

interface FakeRequest {
  headers: Record<string, string>;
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
});
