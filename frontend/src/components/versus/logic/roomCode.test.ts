import { describe, expect, it } from "vitest";
import { formatRoomCode, inviteLink, parseRoomCode } from "./roomCode";

describe("parseRoomCode", () => {
  it.each([
    ["QX7K2M9P", "QX7K2M9P"],
    [" qx7k 2m9p ", "QX7K2M9P"],
    ["https://www.infiniteloldle.com/game/versus/QX7K2M9P", "QX7K2M9P"],
    ["infiniteloldle.com/game/versus/qx7k2m9p/", "QX7K2M9P"],
    ["http://localhost:5173/game/versus/QX7K2M9P?x=1", "QX7K2M9P"],
  ])("reads %j", (input, code) => {
    expect(parseRoomCode(input)).toBe(code);
  });

  it.each([
    "",
    "QX7K",
    "QX7K2M9PP",
    "QX7K-2M9",
    "https://www.infiniteloldle.com/game/versus",
    "https://example.com/QX7K2M9P",
  ])("rejects %j", (input) => {
    expect(parseRoomCode(input)).toBeNull();
  });
});

describe("room code presentation", () => {
  it("splits the code into two groups", () => {
    expect(formatRoomCode("QX7K2M9P")).toBe("QX7K 2M9P");
  });

  it("builds the invite link", () => {
    expect(inviteLink("QX7K2M9P", "https://www.infiniteloldle.com")).toBe(
      "https://www.infiniteloldle.com/game/versus/QX7K2M9P",
    );
  });
});
