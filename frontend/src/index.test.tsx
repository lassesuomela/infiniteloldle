import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const newUser = vi.hoisted(() => vi.fn());

vi.mock("./App", () => ({ default: () => null }));
vi.mock("./utils/NewUser", () => ({ default: newUser }));

describe("index entry point", () => {
  beforeEach(() => {
    vi.resetModules();
    newUser.mockClear();
    document.body.innerHTML = "";
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("throws '#root not found' when the document has no #root element", async () => {
    await expect(import("./index")).rejects.toThrow("#root not found");
    expect(newUser).toHaveBeenCalledTimes(1);
  });

  it("creates the user once and mounts when #root exists", async () => {
    const root = document.createElement("div");
    root.id = "root";
    document.body.appendChild(root);

    await expect(import("./index")).resolves.toBeDefined();
    expect(newUser).toHaveBeenCalledTimes(1);
  });
});
