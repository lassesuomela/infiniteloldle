import express from "express";
import request from "supertest";

describe("esModuleInterop", () => {
  it("default-imports CommonJS packages", () => {
    expect(typeof express).toBe("function");
    expect(typeof request).toBe("function");
  });
});
